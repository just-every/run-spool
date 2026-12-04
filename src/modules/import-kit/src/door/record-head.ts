import type { DoorRequest } from './types.ts';
import { recordChain, incomplete } from './record-chain.ts';
import { recordScope } from './record-writes.ts';
import { sql, statement } from './store.ts';

// A v0.7.56 writer could leave the live index at an ancestor, or seed it
// from a legacy snapshot that omitted older deltas. Its rows must exactly
// match either that stored baseline or the complete reconstructed index.
export function validRecordHead(request:DoorRequest,id:string) {
  const scope=recordScope(request);
  return sql(`(${recordChain}, state AS (
    SELECT record_head FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=?
  ), indexed AS (
    SELECT c.id,c.rank,p.record_delta,p.record_order,p.record_count FROM chain c JOIN ik_door_plans p ON p.id=c.id
    WHERE c.rank >= (SELECT rank FROM chain WHERE id=(SELECT record_head FROM state))
  ), versions AS (
    SELECT r.plan_id,r.record_key,r.ordinal,i.rank,
      ROW_NUMBER() OVER(PARTITION BY record_key ORDER BY i.rank) AS position
    FROM indexed i JOIN ik_door_records r ON r.plan_id=i.id
  ), expected AS (SELECT * FROM versions WHERE position=1),
  live AS (SELECT plan_id,record_key,ordinal FROM ik_door_live_records WHERE installation_id=? AND namespace=?),
  absent AS (SELECT e.rank FROM expected e WHERE NOT EXISTS(SELECT 1 FROM live l
    WHERE l.record_key=e.record_key AND l.plan_id=e.plan_id AND l.ordinal=e.ordinal))
  SELECT NOT EXISTS(SELECT 1 FROM state) OR (
    (NOT EXISTS(SELECT 1 FROM chain c JOIN ik_door_plans p ON p.id=c.id WHERE c.rank=0 AND p.record_delta=1)
      OR (SELECT record_head FROM state)=?)
    AND ((SELECT record_head FROM state) IS NULL OR EXISTS(SELECT 1 FROM indexed))
    AND NOT EXISTS(SELECT 1 FROM live l WHERE NOT EXISTS(SELECT 1 FROM expected e
      WHERE l.record_key=e.record_key AND l.plan_id=e.plan_id AND l.ordinal=e.ordinal))
    AND (NOT EXISTS(SELECT 1 FROM absent) OR (
      (SELECT COUNT(*) FROM live)=(SELECT record_count FROM indexed ORDER BY rank LIMIT 1)
      AND (SELECT record_order FROM indexed ORDER BY rank LIMIT 1)=
        1+(SELECT MIN(rank) FROM indexed WHERE record_delta=0)-(SELECT MIN(rank) FROM indexed)
      AND (SELECT MIN(rank) FROM absent)>(SELECT MIN(rank) FROM indexed WHERE record_delta=0)
      AND NOT EXISTS(SELECT 1 FROM expected e JOIN live l ON l.record_key=e.record_key
        WHERE e.rank>(SELECT MIN(rank) FROM indexed WHERE record_delta=0))))
  ))`,id,...scope,...scope,id,...scope,id);
}

export async function checkRecordHead(request:DoorRequest,id:string) {
  const valid=validRecordHead(request,id);
  if (!await statement(request.options.database,sql(`SELECT 1 WHERE ${valid.sql}`,...valid.params!)).first()) throw incomplete();
}
