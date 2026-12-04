import type { DoorPlanRow, DoorRequest } from './types.ts';
import { recordScope } from './record-writes.ts';
import { DoorError } from './protocol.ts';
import { lineage, snapshotHeld, sql } from './store.ts';

/** Follow delta snapshots back to the index seeded from a complete snapshot. */
export const recordChain = `WITH RECURSIVE chain(id,previous_id,rank,delta,expected) AS (
  SELECT id,previous_id,0,record_delta,
    CASE WHEN record_delta=1 THEN record_source_count ELSE record_count END
  FROM ik_door_plans WHERE id=? AND installation_id=? AND namespace=?
  UNION ALL
  SELECT p.id,p.previous_id,c.rank+1,p.record_delta,
    CASE WHEN p.record_delta=1 THEN p.record_source_count ELSE p.record_count END
  FROM chain c JOIN ik_door_plans p ON p.id=c.previous_id WHERE c.delta=1
)`;

/** A missing version can otherwise make an older row win for the same key. */
export const incompleteRecordPlan = `SELECT 1 FROM chain c WHERE c.expected IS NULL
  OR c.expected<>(SELECT COUNT(*) FROM ik_door_records WHERE plan_id=c.id)
  OR (c.delta=1 AND c.previous_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM chain p WHERE p.id=c.previous_id))`;

export const completeRecordChain = (request:DoorRequest,planId:string) =>
  sql(`(${recordChain} SELECT EXISTS(SELECT 1 FROM chain) AND NOT EXISTS(${incompleteRecordPlan}))`,planId,...recordScope(request));

/** Reversal can move the index only from the current, intact head. A withdrawn
 * snapshot leaves the surviving kit job eligible for its ordinary reversal. */
export async function indexedUndoGuard(request:DoorRequest,row:DoorPlanRow) {
  await lineage(request);
  const db=request.options.database, scope=recordScope(request), held=snapshotHeld(row.id);
  const chain=completeRecordChain(request,row.id);
  const custody=row.record_delta===1
    ? sql(`NOT (${held.sql}) OR (record_head=head_id AND (${chain.sql}))`,...held.params!,...chain.params!)
    : sql('1');
  const ready=`FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=? AND pending_id IS NULL`;
  const state=await db.prepare(`SELECT CASE WHEN (${custody.sql}) THEN 1 ELSE 0 END AS intact ${ready}`)
    .bind(...custody.params??[],...scope,row.id).first<{intact:number}>();
  if (!state) throw new DoorError('import_superseded',409);
  if (state.intact!==1) throw new DoorError('import_lineage_incomplete',409);
  return sql(`EXISTS(SELECT 1 ${ready} AND (${custody.sql}))`,...scope,row.id,...custody.params??[]);
}
