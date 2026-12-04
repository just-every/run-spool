import type { DoorPlanRow, DoorRequest, DoorSnapshot } from './types.ts';
import { depth, expected, incomplete, missing, rankedRecords, recordChain, storedVersions } from './record-chain.ts';
import { checkRecordHead } from './record-head.ts';
import { recordKey, recordScope } from './record-writes.ts';
import { loadSnapshot, sql } from './store.ts';

export async function recordView(request:DoorRequest,id:string,witnessed?:Readonly<DoorSnapshot>) {
  const db=request.options.database, params=[id,...recordScope(request)];
  const layers=(await db.prepare(`${recordChain} SELECT p.*, (${missing}) AS missing,
    (SELECT COUNT(*) FROM ik_door_records WHERE plan_id=c.id) AS stored, ${expected} AS expected
    FROM chain c JOIN ik_door_plans p ON p.id=c.id ORDER BY c.rank`).bind(...params)
    .all<DoorPlanRow & {missing:number;stored:number;expected:number|null}>()).results;
  if (!layers.length) throw incomplete();
  await checkRecordHead(request,id);
  const legacy:DoorSnapshot[]=[];
  for (const layer of layers) {
    if (layer.missing) throw incomplete();
    if (layer.expected!==null) {
      if (layer.expected!==layer.stored) throw incomplete();
      continue;
    }
    if (layer.record_delta || layer.stored) throw incomplete();
    const snapshot=witnessed?.id===layer.id ? witnessed : await loadSnapshot(request,layer);
    if (snapshot.indexed) throw incomplete();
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
  return {prefix,legacy,snapshots,mixed:layers.some(p=>!p.record_delta && p.previous_id!==null)};
}
