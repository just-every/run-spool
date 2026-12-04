import type { DoorPlanRow, DoorRequest } from './types.ts';
import { cacheLegacyRecords, recordScope } from './record-writes.ts';
import { completeRecordChain, incomplete } from './record-chain.ts';
import { recordView } from './record-view.ts';
import { validRecordHead } from './record-head.ts';
import { DoorError } from './protocol.ts';
import { lineage, sql } from './store.ts';

/** Recheck custody in every transaction of a bounded strict Undo. A legacy
 * writer could leave record_head on an ancestor while advancing head_id. */
export async function indexedUndoGuard(request:DoorRequest,row:DoorPlanRow) {
  const current=await lineage(request);
  if (current.head_id!==row.id || current.pending_id) throw new DoorError('import_superseded',409);
  const db=request.options.database, scope=recordScope(request);
  const view=await recordView(request,row.id,{undoPredecessor:row.previous_id});
  await cacheLegacyRecords(request,view.legacy);
  const chain=completeRecordChain(request,row.id);
  const ready=`FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=? AND pending_id IS NULL`;
  const head=validRecordHead(request,row.id);
  const sealed=`NOT EXISTS(SELECT 1 FROM json_each(?) s LEFT JOIN ik_door_plans p ON p.id=json_extract(s.value,'$[0]')
    LEFT JOIN ik_jobs j ON j.id=p.job_id
    WHERE (p.id=? AND j.state IS NOT 'completed') OR p.snapshot_hash IS NOT json_extract(s.value,'$[1]') OR
    (SELECT COUNT(*) FROM ik_door_plan_chunks WHERE plan_id=p.id)<>json_extract(s.value,'$[2]'))`;
  const custody=`(${chain.sql}) AND (${head.sql}) AND ${sealed}`;
  const args=[...chain.params!,...head.params!,JSON.stringify(view.seals),row.previous_id];
  if (!await db.prepare(`SELECT 1 ${ready} AND ${custody}`).bind(...scope,row.id,...args).first()) throw incomplete();
  return sql(`EXISTS(SELECT 1 ${ready} AND ${custody})`,...scope,row.id,...args);
}
