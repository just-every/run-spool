import type { DoorRequest } from './types.ts';
import { DoorError } from './protocol.ts';
import { recordScope } from './record-writes.ts';
import { sql } from './store.ts';

// A legacy catch-up copied only the records embedded in its immediate parent.
// In a mixed chain those can be just one delta. Visit every preceding plan,
// and let the newest version of each source key win across both formats.
export const recordChain = `WITH RECURSIVE chain(id,previous_id,seq,rank,installation_id,namespace) AS (
  SELECT id,previous_id,rowid,0,installation_id,namespace FROM ik_door_plans
  WHERE id=? AND installation_id=? AND namespace=? AND complete=1
  UNION ALL
  SELECT p.id,p.previous_id,p.rowid,c.rank+1,p.installation_id,p.namespace
  FROM chain c JOIN ik_door_plans p ON p.id=c.previous_id AND p.rowid<c.seq
    AND p.installation_id=c.installation_id AND p.namespace=c.namespace AND p.complete=1
)`;

export const missing = `(c.previous_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM chain parent WHERE parent.id=c.previous_id))
  OR NOT EXISTS(SELECT 1 FROM ik_door_plan_chunks WHERE plan_id=c.id)`;
export const expected = 'CASE WHEN p.record_delta=1 THEN p.record_source_count ELSE p.record_count END';
export const incomplete = () => new DoorError('import_lineage_incomplete',409);

export function completeRecordChain(request:DoorRequest,id:string) {
  return sql(`(${recordChain} SELECT EXISTS(SELECT 1 FROM chain) AND NOT EXISTS(
    SELECT 1 FROM chain c JOIN ik_door_plans p ON p.id=c.id WHERE ${missing}
    OR (${expected}) IS NOT (SELECT COUNT(*) FROM ik_door_records WHERE plan_id=c.id)))`,id,...recordScope(request));
}

export const rankedRecords = `ranked AS (
  SELECT plan_id,record_key,ordinal,seq,ROW_NUMBER() OVER(PARTITION BY record_key ORDER BY seq DESC) AS position
  FROM versions), winners AS (SELECT * FROM ranked WHERE position=1)`;
// Depth is stable for the lifetime of a plan, including cursors issued by
// the original indexed writer. Legacy snapshots could reset record_order to 1.
export const depth = '(SELECT MAX(rank)+1 FROM chain)-c.rank';
export const storedVersions = `SELECT r.plan_id,r.record_key,r.ordinal,${depth} AS seq FROM chain c
  JOIN ik_door_records r ON r.plan_id=c.id`;
