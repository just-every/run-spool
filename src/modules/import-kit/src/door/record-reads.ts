import { jsonChunks } from '../d1/sets.ts';
import { DoorError } from './protocol.ts';
import { assertion, sql, transact } from './store.ts';
import { cacheLegacyRecords, recordKey, recordScope, restoreRecordHead } from './record-writes.ts';
import { incomplete } from './record-chain.ts';
import { recordView } from './record-view.ts';
import type { DoorPlanRow, DoorRecord, DoorRequest, DoorSnapshot, DoorTarget } from './types.ts';

const retained = 'Absent from source snapshot; retained in the seed. No deletion proposed.';
const scoped = 'l.installation_id=? AND l.namespace=?';
const head = 'SELECT record_head FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=?';
export const recordPageSize = 80;
type Position = { plan_order: number; ordinal: number };
type Item = Position & { plan_id: string; body: string; record_key:string };
function after(cursor: unknown, report:string, mixed:boolean): [number,number,number] {
  if (cursor === undefined) return [Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,-1];
  if (typeof cursor!=='string') throw new DoorError('invalid_record_cursor',400);
  const legacy=/^\d{1,16}:\d{1,16}$/.test(cursor);
  if (legacy && mixed) {
    throw new DoorError('import_report_restart_required',409,{reason:'Restart this report from its first page.'});
  }
  if (!legacy && !cursor.startsWith(report)) throw new DoorError('invalid_record_cursor',400);
  const position=legacy?cursor:cursor.slice(report.length);
  if (!/^\d{1,16}:\d{1,16}$/.test(position)) throw new DoorError('invalid_record_cursor',400);
  const [id, ordinal] = position.split(':').map(Number);
  if (!Number.isSafeInteger(id) || !Number.isSafeInteger(ordinal)) throw new DoorError('invalid_record_cursor',400);
  return [id,id,ordinal];
}

async function requireCurrent(request:DoorRequest,row:DoorPlanRow) {
  const state=await request.options.database.prepare(head).bind(...recordScope(request),row.id).first<{record_head:string|null}>();
  if (!state) throw new DoorError('import_superseded',409);
  if (row.record_delta && state.record_head!==row.id) throw incomplete();
  return state;
}

export async function previousRecords(request:DoorRequest,row:DoorPlanRow,keys:string[]) {
  const db=request.options.database, scope=recordScope(request);
  const view=await recordView(request,row.id);
  const current=await requireCurrent(request,row);
  if (view.legacy.length || current.record_head!==row.id || view.mixed) {
    await cacheLegacyRecords(request,view.legacy);
    await transact(db,request.authority,[
      assertion(sql('EXISTS(SELECT 1 FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=? AND pending_id IS NULL)',...scope,row.id)),
      ...restoreRecordHead(request,row.id),
    ]);
  }
  const records=new Map<string,DoorRecord>();
  for (const chunk of jsonChunks([...new Set(keys)])) {
    const {results}=await db.prepare(`SELECT r.record_key,r.body,l.plan_id FROM json_each(?) k
      CROSS JOIN ik_door_live_records l JOIN ik_door_records r ON r.plan_id=l.plan_id AND r.record_key=l.record_key
      WHERE ${scoped} AND l.record_key=k.value`).bind(chunk,...scope).all<Item>();
    for (const item of results) records.set(item.record_key,readRecord(item,row.id));
  }
  const meta=await db.prepare(`SELECT record_source_count,record_mapping,
    (SELECT COUNT(*) FROM ik_door_live_records l WHERE ${scoped}) AS total FROM ik_door_plans WHERE id=?`)
    .bind(...scope,row.id).first<{record_source_count:number;record_mapping:string;total:number}>();
  await requireCurrent(request,row);
  if (!meta) throw incomplete();
  return {records,gone:meta.total-records.size,sourceCount:meta.record_source_count,mappingVersion:meta.record_mapping};
}

function readRecord(row: Pick<Item,'body'|'plan_id'>, planId:string, legacy?:DoorRecord):DoorRecord {
  const record=legacy ?? JSON.parse(row.body) as DoorRecord;
  return row.plan_id===planId?record:{...record,explanation:retained};
}

async function pageOf(request:DoorRequest,id:string,cursor:unknown,report:string,seen?:string[],witnessed?:DoorSnapshot) {
  const {prefix,snapshots,mixed}=await recordView(request,id,{witnessed});
  const filter=seen ? [JSON.stringify(seen)] : [];
  const {results}=await request.options.database.prepare(`${prefix.sql}, eligible AS (
    SELECT * FROM winners ${seen?'WHERE record_key NOT IN (SELECT value FROM json_each(?))':''}),
    page AS (SELECT w.* FROM eligible w WHERE w.seq<=? AND (w.seq<? OR w.ordinal>?)
    ORDER BY w.seq DESC,w.ordinal LIMIT ?)
    SELECT p.seq AS plan_order,p.ordinal,p.plan_id,p.record_key,${seen?'NULL':'r.body'} AS body,
      (SELECT COUNT(*) FROM eligible) AS total FROM page p
      LEFT JOIN ik_door_records r ON r.plan_id=p.plan_id AND r.record_key=p.record_key
    ORDER BY p.seq DESC,p.ordinal`)
    .bind(...prefix.params!,...filter,...after(cursor,report,mixed),recordPageSize+1).all<Item & {total:number}>();
  const page=results.slice(0,recordPageSize);
  const last=page.at(-1);
  const next=results.length>recordPageSize && last ? `${report}${last.plan_order}:${last.ordinal}` : undefined;
  return {page,snapshots,total:results[0]?.total??0,next};
}

export async function reportPage(request:DoorRequest,plan:DoorPlanRow,cursor?:unknown,witnessed?:DoorSnapshot) {
  const {page,snapshots,total,next}=await pageOf(request,plan.id,cursor,`v2:reconcile:${plan.id}:`,undefined,witnessed);
  await requireCurrent(request,plan);
  return {records:page.map(item=>readRecord(item,plan.id,snapshots.get(item.plan_id)?.records[item.ordinal])),total,next};
}

export async function gonePage(request:DoorRequest,snapshot:DoorSnapshot,cursor?:unknown) {
  if (!snapshot.previous) return {gone:[],total:0,next:undefined};
  const seen=snapshot.plan.entries.map(entry=>recordKey(entry.source));
  const {page,total,next}=await pageOf(request,snapshot.previous,cursor,`v2:gone:${snapshot.id}:`,seen);
  return {gone:page.map(item=>item.record_key),total,next};
}

export function requireReportPages(request:DoorRequest, more:boolean) {
  if (more && request.options.reportPages===false) throw new DoorError('import_report_client_upgrade_required',409,{reason:'Use a client that reads all import report pages.'});
}

/** Owner history can open a superseded snapshot. Read its target identities
 * from its own lineage without returning every retained source record. */
export async function historicalTargets(request: DoorRequest, snapshot: Readonly<DoorSnapshot>): Promise<Pick<DoorTarget,'kind'|'id'>[]> {
  const {prefix,snapshots,mixed}=await recordView(request,snapshot.id,{witnessed:snapshot});
  const {results}=await request.options.database.prepare(`${prefix.sql}, stored AS (
    SELECT DISTINCT json_extract(t.value,'$.kind') AS kind,json_extract(t.value,'$.id') AS id
    FROM winners w JOIN ik_door_records r ON r.plan_id=w.plan_id AND r.record_key=w.record_key
    CROSS JOIN json_each(r.body,'$.targets') t)
    SELECT kind,id,NULL AS ordinal FROM stored
    UNION ALL SELECT NULL,w.plan_id,w.ordinal FROM winners w WHERE NOT EXISTS(
      SELECT 1 FROM ik_door_records r WHERE r.plan_id=w.plan_id AND r.record_key=w.record_key)
    UNION ALL SELECT NULL,NULL,COUNT(*) FROM winners`)
    .bind(...prefix.params!).all<{kind:string|null;id:string|null;ordinal:number}>();
  const targets=new Map<string,Pick<DoorTarget,'kind'|'id'>>();
  const add=(kind:string,id:string)=>targets.set(JSON.stringify([kind,id]),{kind,id});
  const expected=snapshot.indexed?.records??snapshot.records.length;
  for (const item of results) {
    if (item.kind!==null) add(item.kind,item.id!);
    else if (item.id!==null) {
      const record=snapshots.get(item.id)?.records[item.ordinal];
      if (!record) throw incomplete();
      for (const target of record.targets) add(target.kind,target.id);
    } else if (item.ordinal<expected || (!mixed && item.ordinal!==expected)) throw incomplete();
  }
  return [...targets.values()];
}
