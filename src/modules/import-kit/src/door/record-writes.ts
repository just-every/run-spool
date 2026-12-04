import type { D1Sql } from '../d1/types.ts';
import { jsonChunks } from '../d1/sets.ts';
import type { DoorRequest, DoorSnapshot } from './types.ts';
import { recordView } from './record-view.ts';
import { completeRecordChain, recordChain, rankedRecords, storedVersions } from './record-chain.ts';
import { assertion, snapshotHeld, sql, transact } from './store.ts';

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
export async function cacheLegacyRecords(request:DoorRequest,snapshots:DoorSnapshot[]) {
  for (const snapshot of snapshots) {
    await transact(request.options.database,request.authority,[
      assertion(snapshotHeld(snapshot.id)),
      ...jsonChunks(keyRows(snapshot),400_000).map(body => sql(`INSERT OR IGNORE INTO ik_door_records(plan_id,record_key,ordinal,body)
        SELECT ?,${item(0)},${item(1)},${item(2)} FROM json_each(?) e`,snapshot.id,body)),
      recordMeta(request,snapshot),
    ]);
  }
}

/** A legacy writer supplied no prior pointers. Rebuild the predecessor's
 * materialized index from its own versions in the transaction moving both heads. */
export function restoreRecordHead(request:DoorRequest,id:string|null):D1Sql[] {
  const args=recordScope(request);
  return [
    sql(`DELETE FROM ik_door_live_records WHERE ${scope}`,...args),
    ...(id ? [assertion(completeRecordChain(request,id)),
      // A rebuilt head now uses full depth, including a former v0.7.56 reset.
      sql(`UPDATE ik_door_plans SET record_order=(${recordChain} SELECT COUNT(*) FROM chain) WHERE id=?`,id,...args,id),
      sql(`${recordChain}, versions AS (${storedVersions}), ${rankedRecords}
        INSERT INTO ik_door_live_records(installation_id,namespace,record_key,plan_id,plan_order,ordinal)
        SELECT ?,?,record_key,plan_id,seq,ordinal FROM winners`,id,...args,...args)] : []),
    sql(`UPDATE ik_door_namespaces SET record_head=? WHERE ${scope}`,id,...args),
  ];
}

export async function recordHeadMove(request:DoorRequest,candidate:string,next:string|null,advance:boolean,indexed:boolean):Promise<D1Sql[]> {
  if (advance && indexed) {
    return [liveWrites(request,candidate),sql(`UPDATE ik_door_namespaces SET record_head=? WHERE ${scope}`,candidate,...recordScope(request))];
  }
  // Recovery may be publishing a legacy plan reviewed before the upgrade,
  // or finishing an Undo whose kit transaction committed before the restart.
  const view=await recordView(request,candidate);
  await cacheLegacyRecords(request,view.legacy);
  return [assertion(completeRecordChain(request,candidate)),...restoreRecordHead(request,next)];
}
