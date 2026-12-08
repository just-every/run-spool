import type { DoorPlanRow, DoorRequest } from './types.ts';
import { recordChain, incomplete } from './record-chain.ts';
import { cacheLegacyRecords, recordScope } from './record-writes.ts';
import { verifyRecordRows } from './record-verification.ts';
import { assertion, loadSnapshot, sql, transact } from './store.ts';
import { DoorError } from './protocol.ts';

export const sealOwner=(r:DoorRequest)=>JSON.stringify([r.options.destination,r.options.ownerPrincipalId]);
const brokenLink='c.previous_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM chain parent WHERE parent.id=c.previous_id)';
const stampObjects=['ik_seal_plan_update','ik_seal_heads','ik_seal_chain_revision','ik_seal_chain_scope','ik_seal_chain_delete',...['ik_door_plan_chunks','ik_door_records','live']
  .flatMap(table=>['insert','update','delete'].map(op=>'ik_seal_'+table+'_'+op))];
const dirty='p.record_verified IS NOT p.record_revision OR p.record_verified_for IS NOT ?';
function cachedChain(request:DoorRequest,id:string) {
  return sql(`EXISTS(SELECT 1 FROM ik_door_plans p JOIN ik_door_namespaces n ON n.installation_id=p.installation_id AND n.namespace=p.namespace
    WHERE p.id=? AND p.installation_id=? AND p.namespace=? AND p.complete=1 AND p.chain_verified=n.chain_revision
    AND p.record_verified=p.record_revision AND p.record_verified_for=?)`,id,...recordScope(request),sealOwner(request));
}
function checkedChain(request:DoorRequest,id:string) {
  return sql(`(${recordChain} SELECT EXISTS(SELECT 1 FROM chain) AND NOT EXISTS(
    SELECT 1 FROM chain c JOIN ik_door_plans p ON p.id=c.id WHERE ${brokenLink} OR ${dirty}))`,id,...recordScope(request),sealOwner(request));
}

export function certifiedChain(request:DoorRequest,id:string) {
  const cached=cachedChain(request,id),checked=checkedChain(request,id);
  return sql(`CASE WHEN ${cached.sql} THEN 1 ELSE ${checked.sql} END`,...cached.params!,...checked.params!);
}

type Layer=DoorPlanRow & {record_revision:number;record_total:number|null;stored:number;broken:number;dirty_count:number};
// A cold lineage is certified oldest first and each certified layer persists.
// One request certifies up to 32 layers and stops starting new ones once it has
// verified 4,000 records (the most four full parts could cost before), so a
// lineage of hundreds of small catch-ups finishes in a few retries of the same
// request, and full parts still cost no more per request than they did.
const budget={layers:32,records:4000};
export async function certifyChain(request:DoorRequest,id:string) {
  const db=request.options.database, scope=recordScope(request), owner=sealOwner(request);
  const schema=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE type='trigger' AND name IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(stampObjects)).first<{n:number}>();
  if(schema?.n!==stampObjects.length)throw new DoorError('import_door_schema_outdated',503);
  const cached=cachedChain(request,id);
  if(await db.prepare('SELECT 1 WHERE '+cached.sql).bind(...cached.params!).first())return;
  const {results}=await db.prepare(`${recordChain} SELECT p.*,COUNT(*) OVER() AS dirty_count,(${brokenLink}) AS broken,
    (SELECT COUNT(*) FROM ik_door_records WHERE plan_id=p.id) AS stored
    FROM chain c JOIN ik_door_plans p ON p.id=c.id WHERE ${brokenLink} OR ${dirty}
    ORDER BY c.rank DESC LIMIT ?`).bind(id,...scope,owner,budget.layers).all<Layer>();
  let verified=0,records=0;
  for(const layer of results) {
    if(records>=budget.records)break;
    if(layer.broken)throw incomplete();
    records+=await certifyLayer(request,layer);
    verified++;
  }
  if(results.length && verified<results[0].dirty_count)throw new DoorError('import_lineage_verification_pending',409,
    {remaining:results[0].dirty_count-verified,verified,reason:'Retry the same request to continue verifying retained import data.'});
  const proof=checkedChain(request,id);
  await transact(db,request.authority,[assertion(proof),sql(`UPDATE ik_door_plans SET chain_verified=(
    SELECT chain_revision FROM ik_door_namespaces WHERE installation_id=? AND namespace=?) WHERE id=?`,...scope,id)]);

}

async function certifyLayer(request:DoorRequest,layer:Layer) {
  const db=request.options.database;
  // Capture the revision before loading any bytes. Every writer, including a
  // retained older binary, invalidates the revision in its own transaction.
  if(!await db.prepare('SELECT 1 FROM ik_door_plan_chunks WHERE plan_id=? LIMIT 1').bind(layer.id).first())throw incomplete();
  const snapshot=await loadSnapshot(request,layer);
  const scope=recordScope(request);
  const virgin=layer.record_count===null && !layer.record_delta && !layer.stored && !snapshot.indexed;
  const revision=sql('EXISTS(SELECT 1 FROM ik_door_plans WHERE id=? AND record_revision=?)',layer.id,layer.record_revision);
  if(!virgin){
    if(layer.stored!==snapshot.records.length || layer.record_source_count!==snapshot.sourceCount
      || layer.record_delta!==Number(!!snapshot.indexed) || layer.record_mapping!==snapshot.plan.mappingVersion)throw incomplete();
    await verifyRecordRows(request,snapshot);
  }
  // A .56 baseline may have counted only the nearest legacy snapshot. Keep
  // that count on a still-truncated live cache until its atomic rebuild.
  const historicalTotal=`(${recordChain} SELECT COUNT(DISTINCT r.record_key) FROM chain c JOIN ik_door_records r ON r.plan_id=c.id)`;
  const cardinality=snapshot.previous ? sql(`CASE WHEN EXISTS(SELECT 1 FROM ik_door_namespaces WHERE installation_id=?
    AND namespace=? AND head_id=? AND record_head=head_id AND live_revision=live_verified)
    THEN (SELECT record_total FROM ik_door_plans WHERE id=?) + (SELECT COUNT(*) FROM ik_door_records r WHERE r.plan_id=?
      AND NOT EXISTS(SELECT 1 FROM ik_door_live_records l WHERE l.installation_id=? AND l.namespace=? AND l.record_key=r.record_key))
    ELSE ${historicalTotal} END`,...scope,snapshot.previous,snapshot.previous,layer.id,...scope,layer.id,...scope)
    : sql('?',snapshot.records.length);
  const original=snapshot.indexed?.records??snapshot.records.length;
  await transact(db,request.authority,[assertion(revision),...snapshot.previous?[assertion(certifiedChain(request,snapshot.previous))]:[],...virgin?cacheLegacyRecords(request,snapshot):[],
    sql(`UPDATE ik_door_plans SET record_verified_for=?,record_total=${cardinality.sql},
      record_mixed=(? OR COALESCE((SELECT record_mixed FROM ik_door_plans WHERE id=?),0)),record_kit_namespace=?
      WHERE id=?`,sealOwner(request),...cardinality.params!,Number(!snapshot.indexed && !!snapshot.previous),snapshot.previous,snapshot.kitNamespace,layer.id),
    // Writing derived facts invalidates the generation too. Stamp only after
    // the complete projection and cardinality have been checked in this batch.
    sql('UPDATE ik_door_plans SET record_verified=record_revision WHERE id=?',layer.id),
    assertion(sql('EXISTS(SELECT 1 FROM ik_door_plans WHERE id=? AND record_count IN (?,record_total))',layer.id,original)),
  ]);
  return snapshot.records.length;
}
