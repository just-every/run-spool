import type { D1Database, D1Sql } from '../../modules/import-kit/src/d1/types';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import { rosterEdit } from './roster-targets';

export type Team=[string,string];
export type PolicyProject={id:string;write:boolean;create:boolean;team:Team|null};
type Member={directory:{state:string;workspace?:string};email:string;role:string;grants:{project:string;role:string}[]};
export type PolicyMember={id:string;payload:Member};
const changed=():never=>{throw new DoorError('import_destination_changed',409);};
const job="(SELECT id FROM ik_jobs WHERE destination='spool-owner' AND principal_id=? AND operation_key=?)";
const own=(kind:string,id='k.value')=>`LEFT JOIN ik_provenance v ON v.destination='spool-owner' AND v.target_kind='${kind}' AND v.target_id=${id} AND v.reversed=0 AND v.job_id=${job}`;
const team=(workspace:string|null,name:string|null):Team|null=>workspace!==null && name!==null?[workspace,name]:null;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const rights=(member:Member|null)=>member?.directory?.state==='active'?
 [member.directory.workspace,member.email,member.role,member.grants]:null;

async function projectState(db:D1Database, key:string[], projects:PolicyProject[]) {
 const guards:D1Sql[]=[], changes=new Set<string>(), witness:unknown[]=[];
 let narrows=false;
 if (!projects.length) return {guards,changes,narrows,witness};
 const ids=JSON.stringify(projects.map(p=>p.id));
 const from=`FROM json_each(?) k LEFT JOIN projects p ON p.id=k.value
  LEFT JOIN spool_project_teams t ON t.project=k.value ${own('project')}`;
 const rows=await db.prepare(`SELECT k.value AS id,t.organization,t.team,p.id IS NOT NULL AS present,
  v.id IS NOT NULL AS applied,
  CASE WHEN v.id IS NOT NULL THEN json_extract(v.record_json,'$.before.value.source.directoryTeam')
   ELSE json_extract(m.source,'$.directoryTeam') END AS priorTeam
  ${from} LEFT JOIN sentry_import_targets m ON m.kind='project' AND m.id=k.value`).bind(ids,...key)
  .all<{id:string;organization:string|null;team:string|null;present:number;applied:number;priorTeam:string|null}>();
 const byId=new Map(rows.results.map(row=>[row.id,row]));
 const expected=projects.map(p=>{
  const row=byId.get(p.id) ?? changed();
  const current=team(row.organization,row.team);
  // A project-team upsert may already have committed in an earlier batch.
  // Its original reviewed assignment comes from the same job's before-image.
  const prior=row.priorTeam && JSON.parse(row.priorTeam);
  const before=p.team ? (prior ? team(prior.workspace,prior.team) : null) : current;
  const after=p.team ?? before;
  if (p.team && before && p.team[0]!==before[0]) changed(); // SQL holds the other organization.
  if (!!row.present!==(!!row.applied || !p.create) || !same(current,row.applied?after:before)) changed();
  if (!same(before,after)) {
   changes.add(p.id);
   if (before) narrows=true;
  }
  return [p.id,Number(!p.create),before,after];
 });
 witness.push(expected);
 // Compare the organization and team as native strings. JSON array text
 // can have several encodings for the same Unicode string.
 const expectedTeam=(index:number)=>`CASE WHEN v.id IS NULL
  THEN json_extract(e.value,'$[2][${index}]') ELSE json_extract(e.value,'$[3][${index}]') END`;
 const id="json_extract(e.value,'$[0]')";
 guards.push({sql:`NOT EXISTS(SELECT 1 FROM json_each(?) e
  LEFT JOIN projects p ON p.id=${id} LEFT JOIN spool_project_teams t ON t.project=${id}
  ${own('project',id)} WHERE (p.id IS NOT NULL)<>CASE WHEN v.id IS NOT NULL THEN 1 ELSE json_extract(e.value,'$[1]') END
  OR t.organization IS NOT (${expectedTeam(0)}) OR t.team IS NOT (${expectedTeam(1)}))`,
  params:[JSON.stringify(expected),...key]});
 return {guards,changes,narrows,witness};
}

function directions(prior:Member|null,next:Member) {
 const before=prior?.directory?.state==='active'?prior:null, after=next.directory.state==='active'?next:null;
 if (!before || !after) return {widens:!!after,narrows:!!before};
 if (before.email!==after.email || before.directory.workspace!==after.directory.workspace || before.role!==after.role) {
  return {widens:true,narrows:true};
 }
 const ranks=(m:Member)=>new Map(m.grants.map(g=>[g.project,g.role==='maintainer'?2:1]));
 const previous=ranks(before), desired=ranks(after);
 return {widens:[...desired].some(([id,level])=>level>(previous.get(id)??0)),
  narrows:[...previous].some(([id,level])=>level>(desired.get(id)??0))};
}

async function memberState(db:D1Database,key:string[],members:PolicyMember[]) {
 const guards:D1Sql[]=[], widen=new Set<string>(), narrow=new Set<string>(), active=new Set<string>(), witness:unknown[]=[];
 if (!members.length) return {guards,widen,narrow,active,witness};
 const ids=JSON.stringify(members.map(m=>m.id));
 const from=`FROM json_each(?) k LEFT JOIN spool_import_proposals proposal ON proposal.id=k.value ${own('import-proposal')}`;
 const rows=await db.prepare(`SELECT k.value AS id,CASE WHEN v.id IS NOT NULL
  THEN json_extract(v.record_json,'$.before.value.native.payload') ELSE proposal.payload END AS prior ${from}`).bind(ids,...key)
  .all<{id:string;prior:string|null}>();
 const byId=new Map(rows.results.map(row=>[row.id,row.prior]));
 const expected=members.map(({id,payload})=>{
  const stored=byId.get(id);
  if (stored===undefined) changed();
  const prior=stored?JSON.parse(stored) as Member:null;
  if (prior?.directory?.state==='active' || payload.directory.state==='active') active.add(id);
  const {widens,narrows}=directions(prior,payload);
  if (widens) widen.add(id);
  if (narrows) narrow.add(id);
  return [id,rights(prior),payload.directory.state==='active'?payload.email:null];
 });
 witness.push(expected);
 const id="json_extract(e.value,'$[0]')";
 guards.push({sql:`NOT EXISTS(SELECT 1 FROM json_each(?) e LEFT JOIN spool_import_proposals proposal ON proposal.id=${id}
  ${own('import-proposal',id)}
  WHERE coalesce(${rosterEdit('import-proposal','proposal','NULL')},0)
   OR (v.id IS NULL AND (
    coalesce(json_extract(proposal.payload,'$.directory.state')='active',0)<>(json_type(e.value,'$[1]')='array')
    OR (json_type(e.value,'$[1]')='array' AND (
     json_extract(proposal.payload,'$.directory.workspace') IS NOT json_extract(e.value,'$[1][0]')
     OR json_extract(proposal.payload,'$.email') IS NOT json_extract(e.value,'$[1][1]')
     OR json_extract(proposal.payload,'$.role') IS NOT json_extract(e.value,'$[1][2]')
     OR json_array_length(proposal.payload,'$.grants') IS NOT json_array_length(e.value,'$[1][3]')
     OR EXISTS(SELECT 1 FROM json_each(e.value,'$[1][3]') g WHERE NOT EXISTS(
      SELECT 1 FROM spool_pending_roster_scopes s WHERE s.member=${id} AND
       s.project=json_extract(g.value,'$.project') AND s.role=json_extract(g.value,'$.role')))))))
   OR (json_extract(e.value,'$[2]') IS NOT NULL AND (
    EXISTS(SELECT 1 FROM oa_operators o WHERE o.email=json_extract(e.value,'$[2]'))
    OR EXISTS(SELECT 1 FROM spool_members m WHERE m.email=json_extract(e.value,'$[2]') AND m.id<>${id})))
   OR (v.id IS NOT NULL AND (json_extract(proposal.payload,'$.directory.state')='active') IS NOT
    (json_extract(e.value,'$[2]') IS NOT NULL)))`,
  params:[JSON.stringify(expected),...key]});
 return {guards,widen,narrow,active,witness};
}

export async function destinationEffects(db:D1Database,owner:string,planId:string,projects:PolicyProject[],members:PolicyMember[]) {
 const key=[owner,'door:'+planId];
 const [p,m]=await Promise.all([projectState(db,key,projects),memberState(db,key,members)]);
 const guards=[...p.guards,...m.guards], witness=[...p.witness,...m.witness];
 const people=new Set([...m.widen,...m.narrow]);
 let visibility=p.changes.size>0;
 if (visibility || projects.some(p=>p.create)) {
  // Members with the admin role can open a project directly by id, including
  // teamless projects. The owner's own directory entry already has access.
  // Team readers can also qualify through grants to another project on the
  // affected team. Pending scopes qualify at native sign-in.
  const boundaries=projects.filter(x=>p.changes.has(x.id)).map(x=>[x.id,...x.team!]);
  const selected=visibility?[...m.active]:[];
  for (const id of selected) people.add(id);
  const cohort=`WITH boundaries AS (
    SELECT json_extract(value,'$[0]') project,json_extract(value,'$[1]') organization,
     json_extract(value,'$[2]') team FROM json_each(?)
   ), scopes AS (
    SELECT member,project FROM spool_project_grants UNION ALL SELECT member,project FROM spool_pending_roster_scopes
   )
   SELECT m.id FROM spool_members m WHERE m.state='active' AND m.operator_id IS NOT ?
   AND m.id NOT IN (SELECT value FROM json_each(?)) AND (
    m.role='admin' AND (? OR EXISTS(SELECT 1 FROM boundaries b WHERE b.organization=m.organization))
    OR m.role IN ('member','read-only') AND EXISTS(
      SELECT 1 FROM scopes s LEFT JOIN spool_project_teams t ON t.project=s.project
      JOIN boundaries b ON b.organization=m.organization AND
       (b.project=s.project OR (t.organization=b.organization AND t.team=b.team))
      WHERE s.member=m.id)) ORDER BY m.id`;
  const params=[JSON.stringify(boundaries),owner,JSON.stringify(selected),Number(projects.some(p=>p.create))];
  const snapshot=await db.prepare(`SELECT json_group_array(id) AS ids FROM (${cohort})`).bind(...params).first<{ids:string}>();
  if (!snapshot) changed();
  const ids=JSON.parse(snapshot!.ids) as string[];
  witness.push(ids);
  guards.push({sql:`(WITH current AS (${cohort}), expected AS (SELECT value AS id FROM json_each(?))
   SELECT (SELECT count(*) FROM current)=(SELECT count(*) FROM expected) AND
    NOT EXISTS(SELECT id FROM current EXCEPT SELECT id FROM expected))`,params:[...params,snapshot!.ids]});
  for (const id of ids) people.add(id);
  visibility ||= ids.length>0;
 }
 // A new or reassigned team boundary grants access even in a workspace whose
 // only current administrator is the owner. Count at least one per boundary.
 const measure=Math.max(people.size,p.changes.size);
 const widens=visibility || m.widen.size>0, narrows=p.narrows || m.narrow.size>0;
 // The current evaluator accepts one fact set per class. Neither direction
 // alone may authorize a call that also performs the other direction.
 if (widens && narrows) throw new DoorError('mixed_import_access_directions',409);
 const direction=narrows ? 'narrows' as const : 'widens' as const;
 const guard={sql:guards.length?guards.map(g=>'('+g.sql+')').join(' AND '):'1',params:guards.flatMap(g=>g.params??[])};
 return {people:measure,direction,guard,witness};
}
