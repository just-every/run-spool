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
  const view=await recordView(request,row.id);
  await cacheLegacyRecords(request,view.legacy);
  const chain=completeRecordChain(request,row.id);
  const ready=`FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=? AND pending_id IS NULL`;
  const head=validRecordHead(request,row.id);
  const custody=`(${chain.sql}) AND (${head.sql})`;
  const args=[...chain.params!,...head.params!];
  if (!await db.prepare(`SELECT 1 ${ready} AND ${custody}`).bind(...scope,row.id,...args).first()) throw incomplete();
  return sql(`EXISTS(SELECT 1 ${ready} AND ${custody})`,...scope,row.id,...args);
}
