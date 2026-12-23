import { Buffer } from 'node:buffer';
import type { D1Sql } from '../../modules/import-kit/src/d1/types';
import { DoorError } from '../../modules/import-kit/src/door/protocol.ts';
import type { DoorPlanRow, DoorRequest, DoorSnapshot } from '../../modules/import-kit/src/door/types';
import { canonicalJson } from '../../modules/import-kit/src/provenance/identity';
import { historicalRule, historicalRuleConflicts } from './history-rules';
import { proposalConflicts, proposalKinds } from './history-proposals';
import type { Json } from '../../modules/import-kit/src/types';

type ObjectValue = Record<string, Json>;
type Effect = {kind: string; id: string; before: string | null; native: ObjectValue; project: string; source?: string; rule?: ReturnType<typeof historicalRule>; level?: number};
const unsupported = (): never => { throw new DoorError('unsupported_import_effect',409); };
const conflict = (): never => { throw new DoorError('native_edit_conflict',409); };
function object(value: Json | undefined): ObjectValue {
 if (!value || typeof value!=='object' || Array.isArray(value)) return unsupported();
 return value;
}
function text(value: Json | undefined): string {
 if (typeof value!=='string' || !value) return unsupported();
 return value;
}
function eventPayload(value: Json | undefined) {
 try { return object(JSON.parse(text(value)) as Json); } catch { return unsupported(); }
}

function historyEffects(snapshot: Readonly<DoorSnapshot>) {
 const effects: Effect[] = [], targets = new Set<string>();
 for (const entry of snapshot.plan.entries) {
  if ((!['manifest','projects','issues','events','team-members'].includes(entry.source.kind) &&
   !Object.hasOwn(proposalKinds,entry.source.kind)) || entry.erased || entry.rejection) unsupported();
  for (const item of entry.effects) {
   const {targetKind:kind,targetId:id,expectedRevision,attachment}=item;
   const value=object(item.value), native=object(value.native), source=object(value.source);
   const key=JSON.stringify([kind,id]);
   if (targets.has(key) || attachment || source.preferences!==undefined) unsupported();
   targets.add(key);
   const project=text(kind==='project'?native.id:native.project), before=expectedRevision??null;
   if (kind==='project' && entry.source.kind==='projects' && native.id===id) effects.push({kind,id,before,native,project,source:canonicalJson(source)});
   else if (kind==='import-proposal' && before===null && native.id===id && native.kind===proposalKinds[entry.source.kind] &&
    native.version===1 && native.state==='pending') effects.push({kind,id,before,native,project,source:canonicalJson(source),rule:historicalRule(item)});
   else if (kind==='issue' && entry.source.kind==='issues' && native.id===id && native.state==='open' &&
    native.revision===1 && native.resolved_seq===null && native.latest_release_seq===0) effects.push({kind,id,before,native,project,source:canonicalJson({priority:source.priority??null})});
   else if (kind==='event' && entry.source.kind==='events' && before===null && id===JSON.stringify([project,text(native.id)]) &&
    native.historical===1 && native.release==='' && native.release_seq===0) {
    const payload=eventPayload(native.payload);
    if (payload.dropped!==undefined && payload.dropped!==null) unsupported();
    const sentry=payload.sentry===undefined?{}:object(payload.sentry);
    const severity=sentry.level??'error';
    const level=severity==='error'||severity==='fatal'?3:severity==='warning'?2:1;
    effects.push({kind,id,before,native,project,level});
   } else unsupported();
  }
 }
 const issues=new Map(effects.filter(e=>e.kind==='issue').map(e=>[e.id,e.project]));
 if (effects.some(e=>e.kind==='event' && issues.get(text(e.native.issue))!==e.project)) unsupported();
 return effects;
}

// An issue only commented on or assigned here has a later revision; the targets' own guards compare that one.
const issueColumns=['id','project','fingerprint','algorithm','title','state','first_seen','resolved_seq','latest_release_seq'];
const eventColumns=['id','project','issue','release','release_seq','build','environment','payload','digest','diagnostic','received','occurrence','historical'];
const equals=(columns:string[],row:string,value:string)=>
 `(${columns.map(column=>row+'.'+column).join(',')}) IS (${columns.map(column=>`json_extract(${value},'$.${column}')`).join(',')})`;
const issueChildren=['issue_activity','issue_client_drops','issue_comments','issue_subscriptions','issue_suppressions',
 'issue_recurrence_boundaries','issue_assignments','issue_resolutions','repairs','reproducers','fix_workflows',
 'grouping_routes','alerts','follow_up_alert_work'];

/** Remaining effects are judged on both sides of each import-kit batch. New
 * rows may appear/disappear only with their job's corresponding provenance. */
export async function historyClosure(request:DoorRequest,row:DoorPlanRow,snapshot:Readonly<DoorSnapshot>,action:'apply'|'undo'):Promise<D1Sql> {
 const effects=historyEffects(snapshot);
 const encoded=JSON.stringify(effects);
 // The authority predicate travels with each native batch. Hold captures
 // whose exact equality witness cannot fit a bounded D1 request.
 if (Buffer.byteLength(encoded)>96*1024) unsupported();
 const db=request.options.database;
 const existing=effects.filter(e=>e.kind==='issue' && e.before!==null).map(e=>e.id);
 const priorities=await db.prepare(`SELECT p.issue,p.automatic,p.manual FROM json_each(?) ids
  JOIN issue_priorities p ON p.issue=ids.value`).bind(JSON.stringify(existing)).all();
 if (priorities.results.length!==existing.length) conflict();

 // D1 bounds compound SELECT terms and expression depth, including the
 // surrounding commit fence. Each conflict family gets its own CASE arm.
 const sql=`(
  WITH expected AS MATERIALIZED (
   SELECT json_extract(value,'$.kind') AS kind,json_extract(value,'$.id') AS id,
    json_extract(value,'$.before') AS prior,json_extract(value,'$.project') AS project,
    json_extract(value,'$.native') AS native,json_extract(value,'$.rule') AS rule,json_extract(value,'$.source') AS source,json_extract(value,'$.level') AS level
   FROM json_each(?)
  ), owned AS MATERIALIZED (
   SELECT v.target_kind AS kind,v.target_id AS id,v.reversed,v.record_json AS value
   FROM ik_jobs j JOIN ik_provenance v ON v.job_id=j.id AND v.destination=j.destination
   WHERE j.operation_key=? AND j.principal_id=? AND j.destination=?
  ), current AS MATERIALIZED (
   SELECT e.*,o.reversed,coalesce(o.reversed=0,0) AS applied,
    json_extract(o.value,'$.before.value.native') AS original,
    json_extract(o.value,'$.before.value.source') AS original_source,
    json_extract(o.value,'$.before.here.native.count') AS here_count,
    json_type(o.value,'$.before') AS original_type,
    json_extract(o.value,'$.before.revision') AS original_revision,
    json_extract(o.value,'$.appliedRevision') AS applied_revision
   FROM expected e LEFT JOIN owned o ON o.kind=e.kind AND o.id=e.id
  ), event_stats AS MATERIALIZED (
   SELECT json_extract(native,'$.issue') AS issue,count(*) AS added,sum(applied) AS applied,
    max(json_extract(native,'$.received')) AS latest,max(level) AS highest,
    max(CASE WHEN reversed IS NOT NULL THEN level END) AS published_peak
   FROM current WHERE kind='event' GROUP BY json_extract(native,'$.issue')
  ), issue_witness AS MATERIALIZED (
   SELECT x.*,i.count AS now_count,i.last_seen AS now_seen,
    CASE WHEN x.applied THEN coalesce(x.here_count,json_extract(x.original,'$.count')) ELSE i.count END AS prior_count,
    CASE WHEN x.applied THEN json_extract(x.original,'$.last_seen') ELSE i.last_seen END AS prior_seen,
    (SELECT count(*) FROM events n WHERE n.project=x.project AND n.issue=x.id)-coalesce(s.applied,0) AS carried,
    coalesce(s.added,0) AS added,s.latest,s.highest,s.published_peak
   FROM current x LEFT JOIN issues i ON i.id=x.id LEFT JOIN event_stats s ON s.issue=x.id WHERE x.kind='issue'
  )
  SELECT CASE WHEN EXISTS(SELECT 1 FROM current x WHERE
   (x.reversed IS NOT NULL AND (x.prior IS NOT x.original_revision OR
    x.original_type IS NOT (CASE WHEN x.prior IS NULL THEN 'null' ELSE 'object' END)))
   OR (SELECT m.revision FROM sentry_import_targets m WHERE m.kind=x.kind AND m.id=x.id)
      IS NOT (CASE WHEN x.applied THEN x.applied_revision ELSE x.prior END)
   OR (x.kind='project' AND (
    (x.prior IS NULL AND NOT x.applied AND EXISTS(SELECT 1 FROM projects p WHERE p.id=x.id)) OR
    ((x.prior IS NOT NULL OR x.applied) AND NOT EXISTS(SELECT 1 FROM projects p WHERE ${equals(['id','name','created'],'p','x.native')})) OR
    (x.applied AND x.prior IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects p WHERE ${equals(['id','name','created'],'p','x.original')})) OR
    (x.applied AND (SELECT m.source FROM sentry_import_targets m WHERE m.kind='project' AND m.id=x.id) IS NOT x.source) OR
    (x.prior IS NOT NULL AND json_extract(CASE WHEN x.applied THEN x.original_source ELSE
      (SELECT m.source FROM sentry_import_targets m WHERE m.kind='project' AND m.id=x.id) END,'$.directoryTeam')
      IS NOT json_extract(x.source,'$.directoryTeam')) OR
    ((x.applied OR x.prior IS NOT NULL) AND json_extract(x.source,'$.directoryTeam') IS NOT NULL AND
     NOT EXISTS(SELECT 1 FROM spool_project_teams t WHERE t.project=x.id AND
      t.organization=json_extract(x.source,'$.directoryTeam.workspace') AND t.team=json_extract(x.source,'$.directoryTeam.team'))) OR
    (x.applied AND x.prior IS NULL AND json_extract(x.source,'$.directoryTeam') IS NULL AND
     EXISTS(SELECT 1 FROM spool_project_teams t WHERE t.project=x.id))))
   OR (x.kind='event' AND (
    (NOT x.applied AND EXISTS(SELECT 1 FROM events n WHERE n.project=x.project AND n.id=json_extract(x.native,'$.id'))) OR
    (x.applied AND NOT EXISTS(SELECT 1 FROM events n WHERE ${equals(eventColumns,'n','x.native')})) OR
    (x.applied AND (
     EXISTS(SELECT 1 FROM feedback f WHERE f.project=x.project AND f.event_id=json_extract(x.native,'$.id') AND f.occurrence IS NOT NULL)
     OR ${['event_identities','event_grouping','event_suppressions'].map(table=>`EXISTS(SELECT 1 FROM ${table} c WHERE c.project=x.project AND c.event=json_extract(x.native,'$.id'))`).join(' OR ')}))))
  ) THEN 0
  WHEN EXISTS(SELECT 1 FROM issue_witness w LEFT JOIN issues i ON i.id=w.id WHERE
   (w.prior IS NULL AND NOT w.applied AND i.id IS NOT NULL) OR
   ((w.prior IS NOT NULL OR w.applied) AND NOT coalesce((${equals(issueColumns,'i','w.native')}),0)) OR
   (w.prior IS NULL AND w.applied AND i.revision<>1) OR
   (w.applied AND (w.now_count IS NOT json_extract(w.native,'$.count') OR w.now_seen IS NOT json_extract(w.native,'$.last_seen'))) OR
   (w.prior IS NULL AND (w.carried<>0 OR json_extract(w.native,'$.count') IS NOT w.added)) OR
   (w.prior IS NOT NULL AND (
    w.prior_count IS NOT w.carried OR json_extract(w.native,'$.count') IS NOT (w.carried+w.added) OR
    NOT coalesce((json_extract(w.native,'$.last_seen')=w.prior_seen OR
     json_extract(w.native,'$.last_seen')=max(w.prior_seen,w.latest)),0) OR
    (w.applied AND NOT coalesce((${equals(issueColumns,'i','w.original')}),0)))) OR
   (w.prior IS NULL AND w.applied AND NOT EXISTS(SELECT 1 FROM issue_priorities p WHERE
    p.issue=w.id AND p.project=w.project AND p.manual IS json_extract(w.source,'$.priority') AND p.automatic=coalesce(w.published_peak,1))) OR
   (w.prior IS NOT NULL AND NOT EXISTS(SELECT 1 FROM json_each(?) stable JOIN issue_priorities p ON p.issue=w.id AND p.project=w.project
    WHERE json_extract(stable.value,'$.issue')=w.id AND p.automatic IS json_extract(stable.value,'$.automatic')
    AND (p.manual IS json_extract(stable.value,'$.manual') OR p.manual IS json_extract(w.source,'$.priority')) AND p.automatic>=coalesce(w.highest,1))) OR
   (w.prior IS NULL AND CASE ${issueChildren.map(table=>`WHEN EXISTS(SELECT 1 FROM ${table} c WHERE c.issue=w.id) THEN 1`).join(' ')} ELSE 0 END)
  ) THEN 0
  ${effects.some(e=>e.kind==='import-proposal')?`WHEN EXISTS(${proposalConflicts}) THEN 0`:''}
  ${effects.some(e=>e.kind==='import-proposal' && e.native.kind==='alert')?`WHEN EXISTS(${historicalRuleConflicts}) THEN 0`:''}
  ${action==='apply' && effects.some(e=>e.rule)?`WHEN EXISTS(SELECT 1 FROM current x WHERE x.rule IS NOT NULL
    GROUP BY x.project HAVING sum(1-x.applied)+(SELECT count(*) FROM alert_rules r WHERE r.project=x.project)>20) THEN 0`:''}
  WHEN EXISTS(SELECT 1 FROM audit_context WHERE action IN ('capture.native','capture.sentry','capture.otlp')) THEN 0
  ${action==='undo'?'WHEN EXISTS(SELECT 1 FROM owned o WHERE NOT EXISTS(SELECT 1 FROM expected e WHERE e.kind=o.kind AND e.id=o.id)) THEN 0':''}
  ELSE 1 END
 )`;
 const params=[encoded,'door:'+row.id,request.options.ownerPrincipalId,request.options.destination,JSON.stringify(priorities.results)];
 if (!await db.prepare('SELECT 1 WHERE '+sql).bind(...params).first()) conflict();
 return {sql,params};
}
