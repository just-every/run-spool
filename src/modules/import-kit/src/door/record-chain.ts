import { DoorError } from './protocol.ts';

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

export const incomplete = () => new DoorError('import_lineage_incomplete',409);

export const rankedRecords = `ranked AS (
  SELECT plan_id,record_key,ordinal,seq,ROW_NUMBER() OVER(PARTITION BY record_key ORDER BY seq DESC) AS position
  FROM versions), winners AS (SELECT * FROM ranked WHERE position=1)`;
// Depth is stable for a plan. The original indexed writer could reset record_order to 1.
export const depth = '(SELECT MAX(rank)+1 FROM chain)-c.rank';
export const storedVersions = `SELECT r.plan_id,r.record_key,r.ordinal,${depth} AS seq FROM chain c
  JOIN ik_door_records r ON r.plan_id=c.id`;
