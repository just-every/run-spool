import type { DoorRequest } from './types.ts';
import { incomplete, rankedRecords, recordChain, storedVersions } from './record-chain.ts';
import { certifyChain, certifiedChain } from './record-seals.ts';
import { checkRecordHead } from './record-head.ts';
import { recordScope } from './record-writes.ts';
import { sql } from './store.ts';

export async function recordView(request:DoorRequest,id:string) {
  await certifyChain(request,id);
  const db=request.options.database,scope=recordScope(request),cert=certifiedChain(request,id);
  const info=await db.prepare(`SELECT p.record_total AS total,p.record_source_count AS sources,p.record_mixed AS mixed
    FROM ik_door_plans p WHERE p.id=? AND ${cert.sql}`).bind(id,...cert.params!).first<{total:number;sources:number;mixed:number}>();
  if(!info)throw incomplete();
  const live=await checkRecordHead(request,id,info.total);
  const prefix=sql(`${recordChain}, versions AS (${storedVersions}), ${rankedRecords}`,id,...scope);
  return {...info,live,prefix,cert};
}
