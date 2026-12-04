import { jsonChunks } from '../d1/sets.ts';
import { DoorError } from './protocol.ts';
import { assertion, sql, transact, statement } from './store.ts';
import { recordScope, restoreRecordHead } from './record-writes.ts';
import { incomplete, recordChain } from './record-chain.ts';
import type { D1Sql } from '../d1/types.ts';
import { certifiedChain } from './record-seals.ts';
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
  const revisionQuery=db.prepare(`SELECT live_revision FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=?`).bind(...scope,row.id);
  let observed=await revisionQuery.first<{live_revision:number}>();
  if(!observed)throw new DoorError('import_superseded',409);
  const view=await recordView(request,row.id);
  await requireCurrent(request,row);
  if (view.live===null || row.record_count!==view.total) {
    await transact(db,request.authority,[
      assertion(sql('EXISTS(SELECT 1 FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=? AND pending_id IS NULL AND live_revision=?)',...scope,row.id,observed.live_revision)),
      assertion(view.cert),...restoreRecordHead(request,row.id),
    ]);
    observed=await revisionQuery.first<{live_revision:number}>();
    if(!observed)throw incomplete();
  }
  const records=new Map<string,DoorRecord>();
  for (const chunk of jsonChunks([...new Set(keys)])) {
    const {results}=await db.prepare(`SELECT r.record_key,r.body,l.plan_id FROM json_each(?) k
      CROSS JOIN ik_door_live_records l JOIN ik_door_records r ON r.plan_id=l.plan_id AND r.record_key=l.record_key
      WHERE ${scoped} AND l.record_key=k.value`).bind(chunk,...scope).all<Item>();
    for (const item of results) records.set(item.record_key,readRecord(item,row.id));
  }
  const proof=await db.prepare(`SELECT p.record_mapping FROM ik_door_plans p JOIN ik_door_namespaces n
    ON n.installation_id=p.installation_id AND n.namespace=p.namespace WHERE p.id=? AND n.head_id=p.id
    AND n.record_head=p.id AND n.live_verified=n.live_revision AND n.live_revision=? AND ${view.cert.sql}`)
    .bind(row.id,observed.live_revision,...view.cert.params!).first<{record_mapping:string}>();
  if(!proof)throw incomplete();
  return {records,gone:view.total-records.size,sourceCount:view.sources,mappingVersion:proof.record_mapping};
}

function readRecord(row: Pick<Item,'body'|'plan_id'>, planId:string):DoorRecord {
  const record=JSON.parse(row.body) as DoorRecord;
  return row.plan_id===planId?record:{...record,explanation:retained};
}

async function pageOf(request:DoorRequest,id:string,cursor:unknown,report:string,exclude?:DoorPlanRow) {
  const view=await recordView(request,id), scope=recordScope(request);
  const [seq,,ordinal]=after(cursor,report,!!view.mixed);
  const filter=exclude ? 'AND NOT EXISTS(SELECT 1 FROM ik_door_records x WHERE x.plan_id=? AND x.record_key=w.record_key AND x.ordinal<?)' : '';
  const params=exclude?[exclude.id,exclude.record_source_count]:[];
  const limit=recordPageSize+1;
  let page;
  if(view.live!==null) {
    const branch=(position:string)=>`SELECT w.plan_id,w.record_key,w.ordinal,w.plan_order FROM ik_door_live_records w
      WHERE w.installation_id=? AND w.namespace=? AND ${position} ${filter}`;
    page=sql(`WITH page AS (${branch('w.plan_order=? AND w.ordinal>?')} UNION ALL ${branch('w.plan_order<?')}
      ORDER BY plan_order DESC,ordinal LIMIT ?)`,...scope,seq,ordinal,...params,...scope,seq,...params,limit);
  }else{
    page=sql(`${view.prefix.sql},page AS (SELECT w.plan_id,w.record_key,w.ordinal,w.seq AS plan_order FROM winners w
      WHERE (w.seq<? OR (w.seq=? AND w.ordinal>?)) ${filter} ORDER BY w.seq DESC,w.ordinal LIMIT ?)`,
      ...view.prefix.params!,seq,seq,ordinal,...params,limit);
  }
  const query=sql(`${page.sql} SELECT p.*, ${exclude?'NULL':'r.body'} AS body FROM page p
    ${exclude?'':'JOIN ik_door_records r ON r.plan_id=p.plan_id AND r.record_key=p.record_key'}
    ORDER BY p.plan_order DESC,p.ordinal`,...page.params!);
  const rows=await checkedRows<Item>(request,id,view,query,exclude && certifiedChain(request,exclude.id));
  const items=rows.slice(0,recordPageSize),last=items.at(-1);
  return {items,total:view.total,next:rows.length>recordPageSize && last ? `${report}${last.plan_order}:${last.ordinal}` : undefined};
}

async function checkedRows<T>(request:DoorRequest,id:string,view:Awaited<ReturnType<typeof recordView>>,query:D1Sql,extra?:D1Sql) {
  const db=request.options.database,scope=recordScope(request);
  const guard=sql(`SELECT 1 AS ok WHERE ${view.cert.sql}`+(extra?' AND '+extra.sql:'')+(view.live===null?'':` AND EXISTS(SELECT 1 FROM ik_door_namespaces
    WHERE installation_id=? AND namespace=? AND head_id=? AND live_revision=? AND live_verified=live_revision)`),
    ...view.cert.params!,...extra?.params??[],...view.live===null?[]:[...scope,id,view.live]);
  const [data,proof]=await db.batch([statement(db,query),statement(db,guard)]);
  const rows=<R>(result:unknown)=>Array.isArray(result)?result as R[]:(result as {results:R[]}).results;
  if(!rows<{ok:number}>(proof)[0]?.ok)throw incomplete();
  return rows<T>(data);
}

export async function reportPage(request:DoorRequest,plan:DoorPlanRow,cursor?:unknown) {
  const {items,total,next}=await pageOf(request,plan.id,cursor,`v2:reconcile:${plan.id}:`);
  await requireCurrent(request,plan);
  return {records:items.map(item=>readRecord(item,plan.id)),total,next};
}

export async function gonePage(request:DoorRequest,row:DoorPlanRow,cursor?:unknown) {
  if(!row.previous_id)return {gone:[],total:0,next:undefined};
  const current=await recordView(request,row.id);
  const {items,next}=await pageOf(request,row.previous_id,cursor,`v2:gone:${row.id}:`,{...row,record_source_count:current.sources});
  return {gone:items.map(item=>item.record_key),total:current.total-current.sources,next};
}

export function requireReportPages(request:DoorRequest, more:boolean) {
  if (more && request.options.reportPages===false) throw new DoorError('import_report_client_upgrade_required',409,{reason:'Use a client that reads all import report pages.'});
}

/** Owner history can open a superseded snapshot. Read its target identities
 * from its own lineage without returning every retained source record. */
export async function historicalTargets(request: DoorRequest, snapshot: Readonly<DoorSnapshot>): Promise<Pick<DoorTarget,'kind'|'id'>[]> {
  const view=await recordView(request,snapshot.id),scope=recordScope(request);
  // Seek only versions with native targets. A newer version can clear a
  // target, so the winner check includes every newer version of that key.
  const selected=view.live!==null
    ? sql(`${recordChain} SELECT r.body FROM chain c CROSS JOIN ik_door_records r INDEXED BY ik_seal_target_records ON r.plan_id=c.id
      WHERE EXISTS(SELECT 1 FROM ik_door_live_records l WHERE l.installation_id=? AND l.namespace=? AND l.plan_id=c.id AND l.record_key=r.record_key)`,
      snapshot.id,...scope,...scope)
    : sql(`${recordChain} SELECT r.body FROM chain c CROSS JOIN ik_door_records r INDEXED BY ik_seal_target_records ON r.plan_id=c.id
      WHERE NOT EXISTS(SELECT 1 FROM chain newer CROSS JOIN ik_door_records n ON n.plan_id=newer.id AND n.record_key=r.record_key
        WHERE newer.rank<c.rank)`,snapshot.id,...scope);
  const query=sql(`SELECT DISTINCT json_extract(t.value,'$.kind') AS kind,json_extract(t.value,'$.id') AS id
    FROM (${selected.sql} AND CASE WHEN json_valid(r.body) THEN json_array_length(r.body,'$.targets')>0 END) selected
    CROSS JOIN json_each(selected.body,'$.targets') t`,...selected.params!);
  return checkedRows<{kind:string;id:string}>(request,snapshot.id,view,query);
}
