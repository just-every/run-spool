import type { D1Database, D1Sql } from '../../modules/import-kit/src/d1/types';
import { sizeLimitError } from '../../modules/import-kit/src/door/limits';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import { assertion, authorized, erasedSince, sql, statement, transact } from '../../modules/import-kit/src/door/store';
import type { DoorRequest } from '../../modules/import-kit/src/door/types';
import { choosePrefixes, unnamedSql, type Unnamed } from '../short-ids/assign';
import { base32Sql } from '../short-ids/format';
import { nativeIssue, nativeProject } from './native-identity';

const unmoved = `s.assigned=s.issue AND NOT EXISTS(SELECT 1 FROM issue_short_id_moves m WHERE m.short_id=s.short_id)`;
const creations = `SELECT target_kind, target_id FROM ik_provenance
 WHERE job_id=? AND destination=? AND reversed=? AND target_kind IN ('issue','project')
 AND json_type(record_json,'$.before')='null'`;
const missing = `SELECT i.id,i.project,i.first_seen FROM owned o CROSS JOIN issues i ON i.id=o.target_id
 WHERE o.target_kind='issue' AND NOT EXISTS(SELECT 1 FROM issue_short_ids s WHERE s.project=i.project AND s.assigned=i.id)`;
const portabilityState = `(SELECT json_array(source_identity,epoch,import_job,applying) FROM rer_portability_state WHERE id=1)`;

/** Run before the native issue deletion, inside the kit's guarded reversal. */
export function removeImportIssueShortIds(issueId: string): D1Sql {
 return sql(`DELETE FROM issue_short_ids AS s WHERE s.project=(SELECT project FROM issues WHERE id=?)
  AND s.assigned=? AND ${unmoved}`,issueId,issueId);
}

async function applyShortIds(request: DoorRequest, jobId: string, authority: D1Sql) {
 const db=request.options.database;
 const scope=sql(`WITH owned AS MATERIALIZED (${creations}), missing AS MATERIALIZED (${missing})`,jobId,request.options.destination,0);
 const needed=`SELECT target_id AS id FROM owned WHERE target_kind='project' UNION SELECT project FROM missing`;
 const state = await db.prepare(`SELECT ${portabilityState} AS value`).first<{value:string|null}>();
 const projects=(await statement(db,sql(`${scope.sql} SELECT ${unnamedSql.columns} FROM (${needed}) n
  CROSS JOIN projects p ON p.id=n.id ${unnamedSql.joins} WHERE ${unnamedSql.where}
  ORDER BY p.created,p.id LIMIT ?`,...scope.params!,request.access.maxRecords+1)).all<Unnamed>()).results;
 if (projects.length > request.access.maxRecords) throw new DoorError('import_door_too_large',413);
 const assignments=await choosePrefixes(db,projects);
 await transact(db,authority,[
  ...assignments.length?[assertion(sql(`${portabilityState} IS ?`,state?.value??null)),
   // A project imported while its identifier named its issues takes its name from here on.
   sql(`UPDATE short_id_prefixes AS s SET prefix=json_extract(a.value,'$.prefix') FROM json_each(?) a
    WHERE s.project=json_extract(a.value,'$.id') AND s.prefix=json_extract(a.value,'$.prior')`,JSON.stringify(assignments)),
   sql(`${scope.sql}, needed AS MATERIALIZED (${needed}) INSERT INTO short_id_prefixes(prefix,project,next,created)
    SELECT json_extract(a.value,'$.prefix'),p.id,1,p.created FROM json_each(?) a
    CROSS JOIN needed n ON n.id=json_extract(a.value,'$.id') JOIN projects p ON p.id=n.id
    WHERE NOT EXISTS(SELECT 1 FROM short_id_prefixes s WHERE s.project=p.id)`,...scope.params!,JSON.stringify(assignments))]:[],
  assertion(sql(`NOT EXISTS(${scope.sql} SELECT 1 FROM (${needed}) n JOIN projects p ON p.id=n.id
   WHERE NOT EXISTS(SELECT 1 FROM short_id_prefixes s WHERE s.project=p.id))`,...scope.params!)),
  // Reserve exactly the numbers being assigned, so an apply retry never
  // advances a counter and a catch-up leaves existing aliases in place.
  sql(`${scope.sql} UPDATE short_id_prefixes AS s SET next=MAX(s.next,COALESCE((SELECT MAX(a.number)+1
   FROM issue_short_ids a WHERE a.project=s.project),1))+m.count
   FROM (SELECT project,count(*) AS count FROM missing GROUP BY project) m WHERE s.project=m.project`,...scope.params!),
  sql(`${scope.sql}, numbered AS (
   SELECT m.*,s.prefix,s.next-COUNT(*) OVER (PARTITION BY m.project)
    +ROW_NUMBER() OVER (PARTITION BY m.project ORDER BY m.first_seen,m.id)-1 AS number
   FROM missing m JOIN short_id_prefixes s ON s.project=m.project
  ) INSERT INTO issue_short_ids(short_id,project,issue,assigned,number,created)
   SELECT prefix||'-'||${base32Sql('number')},project,id,id,number,first_seen FROM numbered`,...scope.params!),
 ]);
}

export async function legacyAliasKeys(request: DoorRequest, jobId: string) {
 const db=request.options.database, destination=request.options.destination;
 // Older reversals could commit the issue deletion and lose the response
 // before their separate alias cleanup. Reversed provenance still witnesses
 // the creation, including which project owned the original issue.
 const {results}=await db.prepare(`SELECT target_id AS id,json_extract(record_json,'$.sourceId') AS source
  FROM ik_provenance WHERE job_id=? AND destination=? AND reversed=1 AND target_kind='issue'
  AND json_type(record_json,'$.before')='null'
  AND EXISTS(SELECT 1 FROM issue_short_ids s WHERE s.assigned=ik_provenance.target_id AND ${unmoved})
  AND NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=ik_provenance.target_id) LIMIT ?`).bind(jobId,destination,request.access.maxRecords+1).all<{id:string;source:string}>();
 if (results.length > request.access.maxRecords) throw new DoorError('import_door_too_large',413);
 return results.map(({id,source})=>{
  const [org,project,issue]=JSON.parse(source);
  if (nativeIssue(org,project,issue)!==id) throw new DoorError('import_short_id_conflict',409);
  return [nativeProject(org,project),id];
 });
}

async function removeLegacyAliases(request: DoorRequest, jobId: string, authority: D1Sql) {
 const db=request.options.database, keys=await legacyAliasKeys(request,jobId);
 if (!keys.length) return;
 // Erasure removes both the native project's aliases and its import custody.
 // An extant issue that has since acquired this ID is outside reversal cleanup.
 await transact(db,authority,[sql(`DELETE FROM issue_short_ids WHERE short_id IN (
  SELECT s.short_id FROM json_each(?) k CROSS JOIN issue_short_ids s
   ON s.project=json_extract(k.value,'$[0]') AND s.assigned=json_extract(k.value,'$[1]')
  WHERE ${unmoved} AND NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=s.assigned)
 )`,JSON.stringify(keys))]);
}

/** Only the exact reviewed job's own native creations can allocate or retire IDs. */
export async function maintainImportShortIds(request: DoorRequest, job: {id:string;fence:number;state:string}, planId: string) {
 const {access,options}=request;
 const apply=access.action==='apply' && job.state==='completed';
 const undo=access.action==='undo' && ['undoing','undone','rolling_back','rolled_back'].includes(job.state);
 if (!apply && !undo) return;
 const binding=sql(`EXISTS(SELECT 1 FROM ik_door_plans p JOIN ik_jobs j ON j.id=p.job_id
  WHERE p.id=? AND p.installation_id=? AND p.namespace=? AND p.complete=1 AND j.id=?
  AND j.destination=? AND j.principal_id=? AND j.operation_key='door:'||p.id AND j.fence=? AND j.state=?
  ${apply?`AND p.fingerprint=? AND j.fingerprint=p.fingerprint
   AND EXISTS(SELECT 1 FROM ik_door_plan_chunks c WHERE c.plan_id=p.id)
   AND EXISTS(SELECT 1 FROM ik_door_approvals a WHERE a.plan_id=p.id AND a.fingerprint=p.fingerprint
    AND a.approval_id=? AND a.owner=? AND a.approved_at=?)
   AND NOT EXISTS(SELECT 1 FROM ik_door_apply_failures f WHERE f.plan_id=p.id)`:''})`,
  planId,access.installationId,access.namespace,job.id,options.destination,options.ownerPrincipalId,job.fence,job.state,
  ...apply?[access.fingerprint,access.approvalRecordId,access.email,access.approvedAt]:[]);
 const authority=sql(`(${request.authority.sql}) AND (${binding.sql})
  AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete')
  AND NOT EXISTS(SELECT 1 FROM rer_portability_state WHERE id=1 AND import_job IS NOT NULL)`,
  ...request.authority.params??[],...binding.params!);
 try {
  await authorized(request);
  await (apply?applyShortIds(request,job.id,authority):removeLegacyAliases(request,job.id,authority));
 } catch (error) {
  if (error instanceof DoorError) throw error;
  if (await erasedSince(request).catch(()=>false)) throw new DoorError('erased_during_request',410);
  const limit=sizeLimitError(error);
  if (limit) throw limit;
  await authorized(request);
  throw new DoorError('import_short_id_conflict',409);
 }
}
