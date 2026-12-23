import { afterRosterWrite, beforeRosterWrite, removeRosterMember, rosterEdit } from './roster-targets';
import { importedAlertPrefix } from '../alerts/import-state';
import { archiveReason, importedSuppression, type IssueDecision } from './issue-decision';
import type { D1TargetAdapter, D1Database, D1Sql } from '../../modules/import-kit/src/d1/types.ts';
import { jsonChunks } from '../../modules/import-kit/src/d1/sets.ts';
import type { TargetRow } from '../../modules/import-kit/src/types.ts';
import { sha256, canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
const definitions:Record<string,{table:string;keys:string[];columns:string[]}>= {
  'import-proposal':{table:'spool_import_proposals',keys:['id'],columns:['id','project','kind','payload','state','version','created']},
  project:{table:'projects',keys:['id'],columns:['id','name','created']},
  release:{table:'releases',keys:['project','name'],columns:['project','name','seq','build','created']},
  issue:{table:'issues',keys:['id'],columns:['id','project','fingerprint','algorithm','title','state','revision','count','first_seen','last_seen','resolved_seq','latest_release_seq']},
  event:{table:'events',keys:['project','id'],columns:['id','project','issue','release','release_seq','build','environment','payload','digest','diagnostic','received','occurrence','historical']},
};
const sql=(sql:string,...params:any[]):D1Sql=>({sql,params});
// Approval leaves the reviewed proposal byte-for-byte intact. Native revisions,
// delivery history and independently configured consumers fence old undo plans.
const editedAlert = (proposal: string) => `EXISTS(SELECT 1 FROM alert_rules r WHERE r.id='${importedAlertPrefix}'||${proposal} AND (
  r.revision<>1 OR EXISTS(SELECT 1 FROM alert_history h WHERE h.rule_id=r.id)
  OR EXISTS(SELECT 1 FROM alert_snoozes z WHERE z.scope='rule' AND z.target=r.id)
  OR EXISTS(SELECT 1 FROM spool_team_snoozes z WHERE z.scope='rule' AND z.target=r.id)
  OR EXISTS(SELECT 1 FROM alert_rules other WHERE other.destination=r.id||'-target' AND other.id<>r.id)
  OR EXISTS(SELECT 1 FROM alert_target_destinations d WHERE d.id=r.id||'-target' AND d.label<>r.name)))`;

function nativeEdit(kind: string, native: string, source: string) {
  return kind === 'import-proposal' ? `(${editedAlert(`${native}.id`)} OR ${rosterEdit(kind,native,source)})` : rosterEdit(kind,native,source);
}
function removeImportedAlert(id:string):D1Sql[] {
  const rule=importedAlertPrefix+id;
  const approved=`EXISTS(SELECT 1 FROM spool_import_proposals WHERE id=? AND kind='alert')`;
  const own=`${approved} AND EXISTS(SELECT 1 FROM alert_rules WHERE id=? AND revision=1)`;
  return [
    sql(`DELETE FROM spool_native_audit_actors WHERE audit_id IN (SELECT id FROM audit WHERE kind='alert_rule_created' AND json_extract(detail,'$.rule')=?) AND ${own}`,rule,id,rule),
    sql(`DELETE FROM audit WHERE kind='alert_rule_created' AND json_extract(detail,'$.rule')=? AND ${own}`,rule,id,rule),
    ...['alert_metric_states','alert_metric_events','alert_decisions','alert_cursors','alert_rule_configs','alert_rule_previews'].map(table =>
      sql(`DELETE FROM ${table} WHERE rule_id=? AND ${own}`,rule,id,rule)),
    sql(`DELETE FROM follow_up_feed_custody WHERE alert IN (SELECT id FROM alerts WHERE kind IN ('spike','metric') AND json_extract(payload,'$.rule.id')=?) AND ${own}`,rule,id,rule),
    sql(`DELETE FROM alerts WHERE kind IN ('spike','metric') AND json_extract(payload,'$.rule.id')=? AND ${own}`,rule,id,rule),
    sql(`DELETE FROM alert_target_destinations WHERE id=? AND ${own}`,rule+'-target',id,rule),
    sql(`UPDATE alert_scheduler SET last_spike_rule='' WHERE last_spike_rule=? AND ${own}`,rule,id,rule),
    sql(`DELETE FROM alert_rules WHERE id=? AND revision=1 AND ${approved}`,rule,id),
  ];
}
export function removeSentryTarget(destination:string,kind:string,id:string,removeAlert:(id:string)=>D1Sql[]=removeImportedAlert):D1Sql[] {
    const a=address(destination,kind,id);
    return [...kind==='import-proposal'?[...removeAlert(id),...removeRosterMember(id)]:[],sql(`DELETE FROM ${a.table} WHERE ${a.where}`,...a.values),sql('DELETE FROM sentry_import_targets WHERE kind=? AND id=?',kind,id),
      // Prefixes have no project FK. Remove only this deleted imported project's
      // prefix, so undo restores its auxiliary graph as well as its four targets.
      ...kind==='project'?[sql('DELETE FROM short_id_prefixes WHERE project=? AND NOT EXISTS(SELECT 1 FROM projects WHERE id=?)',id,id)]:[]];
}
/** Whatever people do to an imported issue raises its revision above the 1 it was imported with. `here` holds
 * what the row itself says wherever that differs from the value reported to the import kit, with the revision
 * a catch-up left it at. Guards and writes use the row's own columns, so nothing done meanwhile is lost. */
export type HeldRow = TargetRow & {here?:{native:Record<string,unknown>;nativeRevision?:number;resolution?:Resolution}};
export interface Resolution {mode:string;seen_without_release:number;updated:number;boundary_seq:number|null;observed_seq:number}
function heldRow(row:TargetRow):HeldRow {
  const {native,source}=row.value as any;
  if(row.targetKind!=='issue'||source===null||native.revision===1)return row;
  const {nativeRevision,...named}=source,left=native.revision===nativeRevision;
  return {...row,here:{native:left?{revision:nativeRevision}:{},...nativeRevision===undefined?{}:{nativeRevision}},
    value:{native:left?{...native,revision:1}:native,source:named}};
}
export function ownColumns(row:HeldRow):{native:any;source:any} {
  const {native,source}=row.value as any;
  if(!row.here)return {native,source};
  const {nativeRevision}=row.here;
  return {native:{...native,...row.here.native},source:nativeRevision===undefined?source:{...source,nativeRevision}};
}
/** Priority and the archive's end live beside the issue row; deleting the issue removes both. */
function writeIssueDecision(native:any,source:any):D1Sql[] {
  if(native.algorithm!=='sentry-import-v1'||![undefined,'bugsnag'].includes(source?.vendor))return [];
  const {priority,archived}=(source??{}) as IssueDecision,id=importedSuppression(native.id);
  const value=(mode:string)=>archived?.mode===mode?archived.value:null,deadline=value('until');
  // An archive that had already ended when the import wrote over it comes back ended.
  const active=native.state==='suppressed';
  return [
    sql('UPDATE issue_priorities SET manual=? WHERE project=? AND issue=?',priority??null,native.project,native.id),
    sql('DELETE FROM issue_suppressions WHERE id=?',id),
    ...archived?[sql(`INSERT INTO issue_suppressions(id,project,issue,mode,reason,deadline,occurrence_target,user_target,window_ms,forecast,started,state,ended,historical,observed_count)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0,0)`,id,native.project,native.id,archived.mode,archiveReason(archived,source.vendor),deadline,value('count'),value('users'),
      archived.mode==='escalating'?3600000:null,value('escalating'),Math.min(native.last_seen,...deadline===null?[]:[deadline-1]),active?'active':'expired',active?null:deadline??Date.now())]:[],
  ];
}
function address(destination:string,kind:string,id:string){
  if(destination!=='spool-owner')throw new Error('Invalid import destination');
  const definition=definitions[kind];if(!definition)throw new Error('Invalid native target kind');
  const values=definition.keys.length===1?[id]:JSON.parse(id);
  if(!Array.isArray(values)||values.length!==definition.keys.length||values.some(v=>typeof v!=='string'))throw new Error('Invalid native identity');
  return {...definition,values,where:definition.keys.map(key=>`${key}=?`).join(' AND ')};
}
async function read(db:D1Database,destination:string,kind:string,id:string):Promise<TargetRow|undefined>{
  const a=address(destination,kind,id);
  const source=`(SELECT source FROM sentry_import_targets WHERE kind='project' AND id=n.id)`;
  const native=await db.prepare(`SELECT n.*,${nativeEdit(kind,'n',source)} AS import_native_edited FROM ${a.table} n WHERE ${a.where}`).bind(...a.values).first();
  const metadata=await db.prepare('SELECT revision,source FROM sentry_import_targets WHERE kind=? AND id=?').bind(kind,id).first();
  if(!native){if(metadata)throw new Error('Imported native row missing');return undefined}
  const {import_native_edited:edited,...columns}=native;
  return heldRow({destination,targetKind:kind,targetId:id,revision:edited?`native-edited:${metadata?.revision}`:metadata?.revision??`native:${sha256(canonicalJson(native))}`,value:{native:columns,source:metadata?JSON.parse(metadata.source):null}});
}
type Definition = typeof definitions[string];
function nativeJoin(d:Definition) {
  return d.keys.map((key,i)=>`n.${key}=${d.keys.length===1?'m.id':`json_extract(m.id,'$[${i}]')`}`).join(' AND ');
}
function nativeTarget(row:any,destination:string,kind:string):TargetRow {
  const {import_target_id,import_revision,import_source,import_native_edited,...native}=row;
  return heldRow({destination,targetKind:kind,targetId:import_target_id,
    revision:import_native_edited?'native-edited:'+import_revision:import_revision,value:{native,source:JSON.parse(import_source)}});
}
/** Measure reviewed native values in D1. The adapter stores source as canonical
 * JSON and its native columns are text, integer or null. Object key order
 * does not affect the UTF-8 length of the serialized value. */
export async function sentryNativeFacts(db:D1Database, keys:readonly {kind:string;id:string}[]) {
  const queries=[];
  for(const [kind,d] of Object.entries(definitions)) {
    const ids=[...new Set(keys.filter(key=>key.kind===kind).map(key=>key.id))];
    const native=d.columns.flatMap(key=>[`'${key}'`,`n.${key}`]).join(',');
    const value=`json_object('native',json_object(${native}),'source',json_remove(m.source,'$.nativeRevision'))`;
    const from=`FROM json_each(?) k CROSS JOIN sentry_import_targets m JOIN ${d.table} n ON ${nativeJoin(d)}
      WHERE m.kind=? AND m.id=k.value`;
    for(const chunk of jsonChunks(ids)) queries.push(db.prepare(`SELECT coalesce(sum(octet_length(${value})),0) AS bytes${kind==='project'?',json_group_array(m.id) AS projects':''}
      ${from}`).bind(chunk,kind));
  }
  const reports=queries.length ? await db.batch(queries) as {results:{bytes:number;projects?:string}[]}[] : [];
  const projectIds:string[]=[];
  let nativeBytes=0;
  for(const {results:[result]} of reports) {
    nativeBytes+=result.bytes;
    if(result.projects)projectIds.push(...JSON.parse(result.projects));
  }
  return {projectIds:projectIds.sort(),nativeBytes};
}
// Fence all native columns and source custody. An event's native digest also
// binds its payload, while the diagnostic is written only by the importer.
function matchImportedRows(kind:string,d:Definition,rows:TargetRow[]):D1Sql {
  const compact=kind==='event'?['payload','diagnostic']:[];
  const exact=d.columns.filter(key=>!compact.includes(key));
  const encoder=new TextEncoder();
  const expected=rows.map(row=>{
    const value=ownColumns(row),native=value.native;
    if(!native||value.source===null||Object.keys(native).some(key=>!d.columns.includes(key))||d.columns.some(key=>!(key in native)))throw new Error('Native row schema changed');
    return [row.targetId,row.revision,canonicalJson(value.source),...exact.map(key=>native[key]),
      ...compact.map(key=>typeof native[key]==='string'?encoder.encode(native[key]).length:null)];
  });
  const revision=`CASE WHEN ${nativeEdit(kind,'n','m.source')} THEN 'native-edited:'||m.revision ELSE m.revision END`;
  const actual=[...exact.map(key=>`n.${key}`),...compact.map(key=>`length(CAST(n.${key} AS BLOB))`)];
  const reviewed=actual.map((_,i)=>`json_extract(e.value,'$[${i+3}]')`);
  return sql(`NOT EXISTS(SELECT 1 FROM json_each(?) e WHERE NOT EXISTS(
    SELECT 1 FROM sentry_import_targets m JOIN ${d.table} n ON ${nativeJoin(d)}
    WHERE m.kind=? AND m.id=json_extract(e.value,'$[0]') AND ${revision}=json_extract(e.value,'$[1]')
    AND m.source=json_extract(e.value,'$[2]') AND json_array(${actual.join(',')})=json_array(${reviewed.join(',')})))`,JSON.stringify(expected),kind);
}
export const sentryTargets:D1TargetAdapter={
  read,
  matches(row,destination,kind,id){
    const a=address(destination,kind,id);
    if(!row)return sql(`NOT EXISTS(SELECT 1 FROM ${a.table} WHERE ${a.where}) AND NOT EXISTS(SELECT 1 FROM sentry_import_targets WHERE kind=? AND id=?)`,...a.values,kind,id);
    const value=ownColumns(row),native=value.native;
    if(!native||Object.keys(native).some(key=>!a.columns.includes(key))||a.columns.some(key=>!(key in native)))throw new Error('Native row schema changed');
    const editGuard=` AND coalesce((${nativeEdit(kind,'n',`(SELECT source FROM sentry_import_targets WHERE kind='project' AND id=n.id)`)}),0)=${Number(row.revision.startsWith('native-edited:'))}`;
    const terms=a.columns.map(key=>`${key} IS ?`).join(' AND ');
    const metadata=value.source===null?sql('NOT EXISTS(SELECT 1 FROM sentry_import_targets WHERE kind=? AND id=?)',kind,id):sql('EXISTS(SELECT 1 FROM sentry_import_targets WHERE kind=? AND id=? AND revision=? AND source=?)',kind,id,row.revision.replace(/^native-edited:/,''),canonicalJson(value.source));
    return sql(`EXISTS(SELECT 1 FROM ${a.table} n WHERE ${terms}${editGuard}) AND (${metadata.sql})`,...a.columns.map(key=>native[key]),...metadata.params!);
  },
  write(row){
    const a=address(row.destination,row.targetKind,row.targetId),value=ownColumns(row),native=value.native;
    if(!native||a.columns.some(key=>!(key in native))||Object.keys(native).some(key=>!a.columns.includes(key)))throw new Error('Invalid native row');
    if(a.keys.some((key,index)=>native[key]!==a.values[index]))throw new Error('Native identity mismatch');
    // Undo brings back the resolution a catch-up took the place of.
    const earlier=(row as HeldRow).here?.resolution;
    const alertFence = row.targetKind==='import-proposal'&&native.kind==='alert' ? [
      sql(`INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN NOT EXISTS(
        SELECT 1 FROM spool_import_proposals p JOIN alert_rules r ON r.id=?||p.id WHERE p.id=? AND p.payload<>?
      ) THEN 1 ELSE 0 END`,importedAlertPrefix,row.targetId,native.payload),
      sql('DELETE FROM spool_authority_guards WHERE rowid=last_insert_rowid()'),
    ] : [];
    return [...alertFence,...beforeRosterWrite(row),sql(`INSERT INTO ${a.table}(${a.columns.join(',')}) VALUES(${a.columns.map(()=>'?').join(',')}) ON CONFLICT(${a.keys.join(',')}) DO UPDATE SET ${a.columns.filter(key=>!a.keys.includes(key)).map(key=>`${key}=excluded.${key}`).join(',')}`,...a.columns.map(key=>native[key])),...row.targetKind==='issue'?writeIssueDecision(native,value.source):[],
      ...earlier?[sql('INSERT INTO issue_resolutions(project,issue,mode,seen_without_release,updated,boundary_seq,observed_seq) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
        native.project,native.id,earlier.mode,earlier.seen_without_release,earlier.updated,earlier.boundary_seq,earlier.observed_seq)]:[],...afterRosterWrite(row),
      value.source===null?sql('DELETE FROM sentry_import_targets WHERE kind=? AND id=?',row.targetKind,row.targetId):sql('INSERT INTO sentry_import_targets(kind,id,revision,source) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET revision=excluded.revision,source=excluded.source',row.targetKind,row.targetId,row.revision,canonicalJson(value.source))];
  },
  remove:removeSentryTarget,
  // The native set an import guards is its own imported targets, read in one
  // query per kind however many rows exist; ingested evidence stays outside it.
  async list(db,destination){
    if(destination!=='spool-owner')throw new Error('Invalid import destination');
    const rows:TargetRow[]=[];
    for(const [kind,definition] of Object.entries(definitions)){
      const {results}=await db.prepare(`SELECT n.*,${nativeEdit(kind,'n','m.source')} AS import_native_edited,m.id AS import_target_id,m.revision AS import_revision,m.source AS import_source FROM sentry_import_targets m JOIN ${definition.table} n ON ${nativeJoin(definition)} WHERE m.kind=? ORDER BY m.id`).bind(kind).all<any>();
      for(const row of results)rows.push(nativeTarget(row,destination,kind));
    }
    return rows;
  },
  async listSelected(db,destination,keys){
    if(destination!=='spool-owner')throw new Error('Invalid import destination');
    const rows:TargetRow[]=[], guards:D1Sql[]=[];
    for(const [kind,d] of Object.entries(definitions)){
      const ids=[...new Set(keys.filter(key=>key.kind===kind).map(key=>key.id))];
      for(let i=0;i<ids.length;i+=32){
        const encoded=JSON.stringify(ids.slice(i,i+32));
        const {results}=await db.prepare(`SELECT n.*,${nativeEdit(kind,'n','m.source')} AS import_native_edited,
          m.id AS import_target_id,m.revision AS import_revision,m.source AS import_source
          FROM json_each(?) k CROSS JOIN sentry_import_targets m JOIN ${d.table} n ON ${nativeJoin(d)}
          WHERE m.kind=? AND m.id=k.value`).bind(encoded,kind).all<any>();
        const found=results.map(row=>nativeTarget(row,destination,kind));
        rows.push(...found);
        guards.push(sql(`(SELECT count(*) FROM json_each(?) k CROSS JOIN sentry_import_targets m
          JOIN ${d.table} n ON ${nativeJoin(d)} WHERE m.kind=? AND m.id=k.value)=?`,encoded,kind,found.length));
        if(found.length)guards.push(matchImportedRows(kind,d,found));
      }
    }
    return {rows,guards};
  },
  matchesMany(rows,destination){
    if(destination!=='spool-owner')throw new Error('Invalid import destination');
    const guards:D1Sql[]=[];
    for(const [kind,d] of Object.entries(definitions)){
      const expected=rows.filter(row=>row.targetKind===kind);
      guards.push(sql('(SELECT count(*) FROM sentry_import_targets WHERE kind=?)=?',kind,expected.length));
      guards.push(matchImportedRows(kind,d,expected));
    }
    guards.push(this.matchesCount!(rows.length,destination));
    return guards;
  },
  matchesCount(count,destination){
    if(destination!=='spool-owner')throw new Error('Invalid import destination');
    return sql(`(SELECT COUNT(*) FROM sentry_import_targets)=? AND NOT EXISTS(SELECT 1 FROM sentry_import_targets m WHERE ${Object.entries(definitions).map(([kind,d])=>`(m.kind='${kind}' AND NOT EXISTS(SELECT 1 FROM ${d.table} n WHERE ${d.keys.map((key,index)=>`n.${key}=${d.keys.length===1?'m.id':`json_extract(m.id,'$[${index}]')`}`).join(' AND ')}))`).join(' OR ')})`,count);
  },
};
