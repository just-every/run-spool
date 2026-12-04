import type { DoorPlanRow, DoorRequest, DoorSnapshot } from './types.ts';
import { depth, expected, incomplete, missing, rankedRecords, recordChain, storedVersions } from './record-chain.ts';
import { readD1ImportJob } from '../d1/jobs.ts';
import { kitContext } from './authority.ts';
import { verifyRecordRows } from './record-verification.ts';
import { checkRecordHead } from './record-head.ts';
import { recordKey, recordScope } from './record-writes.ts';
import { loadSnapshot, sql } from './store.ts';

type ViewOptions = {witnessed?:Readonly<DoorSnapshot>; undoPredecessor?:string|null};

export async function recordView(request:DoorRequest,id:string,{witnessed,undoPredecessor}:ViewOptions={}) {
  const db=request.options.database, params=[id,...recordScope(request)];
  const layers=(await db.prepare(`${recordChain} SELECT p.*, (${missing}) AS missing,
    (SELECT COUNT(*) FROM ik_door_plan_chunks WHERE plan_id=c.id) AS chunks,
    (SELECT COUNT(*) FROM ik_door_records WHERE plan_id=c.id) AS stored, ${expected} AS expected
    FROM chain c JOIN ik_door_plans p ON p.id=c.id ORDER BY c.rank`).bind(...params)
    .all<DoorPlanRow & {missing:number;chunks:number;stored:number;expected:number|null}>()).results;
  if (!layers.length) throw incomplete();
  await checkRecordHead(request,id);
  const legacy:DoorSnapshot[]=[];
  const seals:[string,string,number][]=[];
  for (const layer of layers) {
    if (layer.missing) throw incomplete();
    const snapshot=witnessed?.id===layer.id ? witnessed : await loadSnapshot(request,layer);
    if (layer.id===undoPredecessor && (!layer.job_id ||
      (await readD1ImportJob(layer.job_id,kitContext(request,snapshot))).state!=='completed')) throw incomplete();
    seals.push([layer.id,layer.snapshot_hash,layer.chunks]);
    if (layer.expected!==null) {
      if (layer.record_delta!==Number(!!snapshot.indexed) || layer.record_source_count!==snapshot.sourceCount
        || layer.record_count!==(snapshot.indexed?.records ?? snapshot.records.length)
        || layer.record_mapping!==snapshot.plan.mappingVersion || layer.stored!==snapshot.records.length) throw incomplete();
      await verifyRecordRows(request,snapshot);
      continue;
    }
    if (layer.record_delta || layer.stored || snapshot.indexed) throw incomplete();
    legacy.push(snapshot);
  }
  // Only keys and ordinals enter the query. The verified legacy snapshots
  // supply bodies in memory for the records that actually win.
  const extra=new Map<string,[string,string,number]>();
  const snapshots=new Map(legacy.map(s=>[s.id,s]));
  for (const snapshot of legacy) {
    snapshot.records.forEach((record,ordinal)=>{
      const key=recordKey(record);
      if (!extra.has(key)) extra.set(key,[snapshot.id,key,ordinal]);
    });
  }
  const prefix=sql(`${recordChain}, versions AS (${storedVersions} UNION ALL
    SELECT c.id,json_extract(e.value,'$[1]'),json_extract(e.value,'$[2]'),${depth}
    FROM json_each(?) e JOIN chain c ON c.id=json_extract(e.value,'$[0]')),
    ${rankedRecords}`,...params,JSON.stringify([...extra.values()]));
  return {prefix,legacy,snapshots,seals,mixed:layers.some(p=>!p.record_delta && p.previous_id!==null)};
}
