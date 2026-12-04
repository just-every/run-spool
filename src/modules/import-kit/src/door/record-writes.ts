import type { D1Sql } from '../d1/types.ts';
import { jsonChunks } from '../d1/sets.ts';
import type { DoorRequest, DoorSnapshot } from './types.ts';
import { recordView } from './record-view.ts';
import { certifiedChain } from './record-seals.ts';
import { recordChain, depth, rankedRecords, storedVersions } from './record-chain.ts';
import { assertion, sql } from './store.ts';

export const recordScope = (request: DoorRequest) => [request.access.installationId, request.access.namespace] as const;
const scope = 'installation_id=? AND namespace=?';
const item = (i: number) => `json_extract(e.value,'$[${i}]')`;
export const recordKey = (record: { kind: string; sourceId: string }) => JSON.stringify([record.kind,record.sourceId]);
const keyRows = (snapshot: DoorSnapshot) => snapshot.records.map((r,i) => [recordKey(r),i,JSON.stringify(r)]);

function liveWrites(request: DoorRequest, planId: string): D1Sql {
  return sql(`INSERT INTO ik_door_live_records(installation_id,namespace,record_key,plan_id,plan_order,ordinal)
    SELECT ?,?,r.record_key,p.id,p.record_order,r.ordinal FROM ik_door_plans p JOIN ik_door_records r ON r.plan_id=p.id
    WHERE p.id=? ON CONFLICT(installation_id,namespace,record_key)
    DO UPDATE SET plan_id=excluded.plan_id,plan_order=excluded.plan_order,ordinal=excluded.ordinal`, ...recordScope(request),planId);
}

export function stageRecords(request: DoorRequest, snapshot: DoorSnapshot): D1Sql[] {
  return [recordMeta(request,snapshot),...jsonChunks(keyRows(snapshot), 400_000).map(body => sql(`INSERT INTO ik_door_records
    (plan_id,record_key,ordinal,body,prior_plan,prior_order,prior_ordinal)
    SELECT ?,${item(0)},${item(1)},${item(2)},l.plan_id,l.plan_order,l.ordinal FROM json_each(?) e
    LEFT JOIN ik_door_live_records l ON l.installation_id=? AND l.namespace=? AND l.record_key=${item(0)}`,
    snapshot.id,body,...recordScope(request)))];
}

function recordMeta(request:DoorRequest,snapshot: DoorSnapshot): D1Sql {
  return sql(`UPDATE ik_door_plans SET record_delta=?,record_count=?,record_source_count=?,record_mapping=?,
    record_order=1+(${recordChain} SELECT COUNT(*) FROM chain) WHERE id=?`,
    Number(!!snapshot.indexed),snapshot.indexed?.records ?? snapshot.records.length,snapshot.sourceCount,snapshot.plan.mappingVersion,snapshot.previous,...recordScope(request),snapshot.id);
}

/** Cache verified legacy rows without changing the active head. Erasure and
 * concurrent cache fills are fenced by the same snapshot and transaction. */
export function cacheLegacyRecords(request:DoorRequest,snapshot:DoorSnapshot):D1Sql[] {
  return [...jsonChunks(keyRows(snapshot),400_000).map(body => sql(`INSERT INTO ik_door_records(plan_id,record_key,ordinal,body)
    SELECT ?,${item(0)},${item(1)},${item(2)} FROM json_each(?) e`,snapshot.id,body)),recordMeta(request,snapshot)];
}

function correctedRecordMeta(request:DoorRequest,id:string) {
  return sql(`UPDATE ik_door_plans SET record_count=record_total,record_verified=record_revision+1,
    record_order=(${recordChain} SELECT COUNT(*) FROM chain) WHERE id=?`,id,...recordScope(request),id);
}

/** A legacy writer supplied no prior pointers. Rebuild the predecessor's
 * materialized index from its own versions in the transaction moving both heads. */
export function restoreRecordHead(request:DoorRequest,id:string|null,undone?:string):D1Sql[] {
  const args=recordScope(request);
  // A complete current head changes only the retiring layer's keys. Resolve
  // their previous winners from authenticated rows, including legacy layers
  // whose writer never stored previous pointers.
  const versions=undone ? `SELECT r.plan_id,r.record_key,r.ordinal,${depth} AS seq FROM ik_door_records changed
    CROSS JOIN chain c CROSS JOIN ik_door_records r ON r.plan_id=c.id AND r.record_key=changed.record_key WHERE changed.plan_id=?` : storedVersions;
  return [
    sql(`DELETE FROM ik_door_live_records WHERE ${scope}`+(undone?' AND plan_id=?':''),...args,...undone?[undone]:[]),
    ...(id ? [assertion(certifiedChain(request,id)),
      // A rebuilt head now uses full depth, including a former v0.7.56 reset.
      correctedRecordMeta(request,id),
      sql(`${recordChain}, versions AS (${versions}), ${rankedRecords}
        INSERT INTO ik_door_live_records(installation_id,namespace,record_key,plan_id,plan_order,ordinal)
        SELECT ?,?,record_key,plan_id,seq,ordinal FROM winners`,id,...args,...undone?[undone]:[],...args)] : []),
    sql(`UPDATE ik_door_namespaces SET record_head=?,live_verified=live_revision+(record_head IS NOT ?) WHERE ${scope}`,id,id,...args),
  ];
}

export async function recordHeadMove(request:DoorRequest,candidate:string,next:string|null,advance:boolean,indexed:boolean):Promise<D1Sql[]> {
  const {cert}=await recordView(request,candidate),args=recordScope(request);
  if (advance && indexed) {
    // A retained Worker may have published a partial materialization. Use the
    // delta only if its starting index is the verified, complete predecessor.
    const state=await request.options.database.prepare(`SELECT live_revision FROM ik_door_namespaces
      WHERE ${scope} AND (live_verified=live_revision OR (head_id IS NULL AND NOT EXISTS(
        SELECT 1 FROM ik_door_live_records WHERE ${scope})))`).bind(...args,...args).first<{live_revision:number}>();
    if(state)return [assertion(cert),assertion(sql(`EXISTS(SELECT 1 FROM ik_door_namespaces WHERE ${scope} AND live_revision=?)`,...args,state.live_revision)),
      correctedRecordMeta(request,candidate),liveWrites(request,candidate),
      sql(`UPDATE ik_door_namespaces SET record_head=? WHERE ${scope}`,candidate,...args)];
  }
  return [assertion(cert),...restoreRecordHead(request,next)];
}
