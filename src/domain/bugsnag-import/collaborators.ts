import { normalizeEmail } from '../../modules/operator-auth/policy.mjs';
import { sha256, canonicalJson, attachmentHash } from '../../modules/import-kit/src/provenance/identity';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import { authorized, lineage, loadSnapshot, planRow } from '../../modules/import-kit/src/door/store';
import type { DoorRequest, DoorSnapshot, DoorTarget } from '../../modules/import-kit/src/door/types';
import type { D1Database as ImportDatabase } from '../../modules/import-kit/src/d1/types';
import { ownerBatch, type OwnerSession } from '../owner-authority';
import { auditCommit } from '../audit/context';
import { check, name, type Grant } from '../members/input';
import { s } from '../members/model';
import { scrub } from '../privacy';
import type { PersistedImport } from '../../modules/import-kit/src/types';

const idFor = (kind: string, org: string, id: string) => 'bugsnag-' + sha256(canonicalJson([kind, org, id])).slice(0, 32);
type Candidate = {sourceId:string; email:string; name:string; created:number; member:string; operator:string; grants:Grant[]; warnings:string[]};
type Disposition = {sourceId:string; state:'ready'|'active'|'not_carried'; reason:string|null; memberId?:string; grants?:Grant[]; warnings:string[]};
type LocalPerson = {operator_id:string|null; operator_status:string|null; operator_role:string|null; operator_name:string|null; operator_email:string|null; member_operator:string|null; id:string|null; organization:string|null; name:string|null; role:string|null; state:string|null; grants:string};
type Organization = {id:string; name:string; created:number; source_id:string|null};
const grantKey = (grants: Grant[]) => canonicalJson(grants.map(({project,role}) => [project,role]).sort());

function sourceRoster(snapshot: DoorSnapshot) {
 const projects = new Map<string,string>();
 const bindings = new Map(snapshot.records.map(row => [canonicalJson([row.kind,row.sourceId]),row.targets]));
 for (const entry of snapshot.plan.entries) {
  if (entry.source.kind !== 'projects' || entry.rejection) continue;
  const target = bindings.get(canonicalJson(['projects',entry.source.sourceId]))?.find(row => row.kind === 'project');
  if (target) projects.set((entry.source.payload as any).data.id, target.id);
 }
 const org = (snapshot.plan.entries.find(entry => entry.source.kind === 'manifest')?.source.payload as any).organization;
 const candidates: Candidate[] = [], refused: Disposition[] = [];
 const seen = new Set<string>(), duplicates = new Set<string>();
 for (const entry of snapshot.plan.entries.filter(entry => entry.source.kind === 'collaborators')) {
  const sourceId = entry.source.sourceId, {data:row,project} = entry.source.payload as any;
  try {
   if (entry.rejection) throw new Error(entry.rejection);
   if (project !== null) throw new Error('Project collaborator inventory stays private; activation requires the organization collaborator response.');
   const email=normalizeEmail(row.email);
   if (seen.has(email)) duplicates.add(email);
   seen.add(email);
   if (row.pending_invitation === true) throw new Error('Pending Bugsnag invitation; no invitation or active access was created.');
   if (row.paid_for === false) throw new Error('Bugsnag dashboard access was locked; no active access was created.');
   if (row.pending_invitation !== false || row.paid_for !== true || typeof row.is_admin !== 'boolean') throw new Error('Bugsnag invitation, dashboard access or role is unverified.');
   const created = validDate(row.created_at);
   const label = row.name == null ? 'Bugsnag collaborator' : name(row.name);
   if (created === null) throw new Error('Bugsnag collaborator creation time is missing or invalid.');
   if (!row.project_roles || typeof row.project_roles !== 'object' || Array.isArray(row.project_roles)) throw new Error('Bugsnag project_roles is missing or invalid.');
   const roles = new Map<string,string>(Object.entries(row.project_roles));
   if (row.is_admin) for (const id of projects.keys()) roles.set(id,'project_owner');
   const warnings: string[] = [], grants: Grant[] = [];
   if (row.is_admin) warnings.push('Organization administrator maps to project maintainer on the exported projects; no installation-wide admin role is granted.');
   for (const [sourceProject, role] of roles) {
    const project = projects.get(sourceProject);
    if (!project || !['project_owner','project_member'].includes(role)) {
     warnings.push('A source grant names a project or role that could not be mapped.');
     continue;
    }
    grants.push({project,role:role === 'project_owner' ? 'maintainer' : 'member'});
   }
   if (Array.isArray(row.project_ids) && row.project_ids.some((id:string) => !roles.has(id))) warnings.push('Deprecated project_ids lists access missing from project_roles; access was not inferred.');
   if (grants.length) warnings.push('Spool project roles use native permissions, including release and deploy-key management for project members.');
   if (row.name == null) warnings.push('No display name was exported. Spool uses a generic collaborator label.');
   else if (label !== row.name) warnings.push('Name was trimmed or scrubbed by Spool.');
   candidates.push({sourceId,email,name:label,created,member:idFor('member',org.id,row.id),operator:idFor('operator',org.id,row.id),grants,warnings});
  } catch (error) {
   refused.push({sourceId,state:'not_carried',reason:(error as Error).message,warnings:[]});
  }
 }
 return {org,projects:[...projects.values()],candidates:candidates.filter(row => {
  if (!duplicates.has(row.email)) return true;
  refused.push({sourceId:row.sourceId,state:'not_carried',reason:'Several Bugsnag collaborator IDs share this address; no identity was chosen.',warnings:row.warnings});
  return false;
 }),refused};
}

async function inspectRoster(db: ImportDatabase, snapshot: DoorSnapshot) {
 const source = sourceRoster(snapshot);
 const organization = await db.prepare(`SELECT org.id,org.name,org.created,b.source_id FROM spool_organizations org
  LEFT JOIN ik_bugsnag_organizations b ON b.organization=org.id ORDER BY org.created,org.id LIMIT 1`).first<Organization>();
 const label=scrub(source.org.name.trim().replace(/\x7f/g,' '));
 const organizationName=label.length<=120?label:label.slice(0,119).replace(/[\ud800-\udbff]$/u,'')+'…';
 const sourceKey = idFor('organization',source.org.id,source.org.id);
 const boundSource = organization?.source_id ?? (organization?.id.match(/^bugsnag-[a-f0-9]{32}$/) ? organization.id : null);
 const wrongOrganization = !!boundSource && boundSource !== sourceKey;
 const wanted = JSON.stringify(source.candidates.map(row => [row.email,row.operator,row.member]));
 const people = await db.prepare(`SELECT json_extract(wanted.value,'$[0]') email,o.id operator_id,o.email operator_email,
  m.operator_id member_operator,o.status operator_status,o.role operator_role,o.display_name operator_name,
  m.id,m.organization,m.name,m.role,m.state,
  (SELECT json_group_array(json_object('project',g.project,'role',g.role)) FROM spool_project_grants g
   JOIN spool_project_teams t ON t.project=g.project AND t.organization=m.organization WHERE g.member=m.id) grants
  FROM json_each(?) wanted LEFT JOIN oa_operators o ON o.email=json_extract(wanted.value,'$[0]') OR o.id=json_extract(wanted.value,'$[1]')
  LEFT JOIN spool_members m ON m.email=json_extract(wanted.value,'$[0]') OR m.operator_id=o.id OR m.id=json_extract(wanted.value,'$[2]')`).bind(wanted).all<LocalPerson & {email:string}>();
 const byEmail = new Map<string,LocalPerson[]>();
 for (const row of people.results) byEmail.set(row.email,[...(byEmail.get(row.email)??[]),row]);
 const unbound = await db.prepare(`SELECT project FROM spool_project_teams WHERE organization IS NOT ?
   AND project IN (SELECT value FROM json_each(?))`).bind(organization?.id??null,JSON.stringify(source.projects)).all<{project:string}>();
 const conflicted = new Set(unbound.results.map(row => row.project));
 const dispositions = [...source.refused], fresh:Candidate[] = [];
 for (const row of source.candidates) {
  const local = byEmail.get(row.email) ?? [], person = local[0], warnings = row.warnings;
  const result = {sourceId:row.sourceId,warnings,grants:row.grants};
  if (wrongOrganization) {
   dispositions.push({...result,state:'not_carried',reason:'The destination roster belongs to another Bugsnag organization.'});
  } else if (row.grants.some(g => conflicted.has(g.project))) {
   dispositions.push({...result,state:'not_carried',reason:'A mapped project belongs to another Spool organization.'});
  } else if (local.length > 1) {
   dispositions.push({...result,state:'not_carried',reason:'The address matches multiple native membership records.'});
  } else if (person?.operator_role === 'owner' && person.operator_email === row.email && person.operator_status === 'active') {
   dispositions.push({...result,state:'active',memberId:person.id??undefined,reason:'Matched the current installation owner. Existing ownership and profile were preserved.'});
  } else if (person?.id || person?.operator_id) {
   const exact = person.id && person.operator_email === row.email && person.operator_id === person.member_operator && person.state === 'active' && person.operator_status === 'active'
    && person.role === 'member' && person.operator_role === 'member' && person.organization === organization?.id
    && person.name === row.name && person.operator_name === row.name && grantKey(JSON.parse(person.grants)) === grantKey(row.grants);
   dispositions.push(exact
    ? {...result,state:'active',memberId:person.id!,reason:null}
    : {...result,state:'not_carried',reason:'An existing Spool account differs in state, profile or access; it was left untouched.'});
  } else {
   dispositions.push({...result,state:'ready',reason:null});
   fresh.push(row);
  }
 }
 return {...source,organization,organizationName,sourceKey,wrongOrganization,dispositions,fresh};
}

/** The inert import never creates access. A current owner may approve the
 * completed head's roster in one transaction, without creating any sign-in
 * session, invitation, credential, notification or delivery. */
export async function activateBugsnagCollaborators(db: D1Database, request: DoorRequest, session: OwnerSession, planId: string, fingerprint: string) {
 await authorized(request);
 const row = await planRow(request,planId);
 const head = await lineage(request);
 if (!row.job_id || row.fingerprint !== fingerprint || head.head_id !== planId || head.pending_id) throw new DoorError('bugsnag_roster_review_changed',409);
 const snapshot = await loadSnapshot(request,row);
 if ((snapshot.plan.entries.find(entry => entry.source.kind === 'manifest')?.source.payload as any)?.vendor !== 'bugsnag') throw new DoorError('unknown_import_source',400);
 const roster = await inspectRoster(db,snapshot);
 if (roster.wrongOrganization) return {created:0,collaborators:roster.dispositions};
 const orgId = roster.organization?.id ?? roster.sourceKey;
 const projects = JSON.stringify(roster.projects);
 if (roster.organization?.source_id === roster.sourceKey && !roster.fresh.length &&
     !await db.prepare(`SELECT 1 FROM json_each(?) p WHERE NOT EXISTS(
      SELECT 1 FROM spool_project_teams t WHERE t.project=p.value AND t.organization=?) LIMIT 1`).bind(projects,orgId).first()) {
  await authorized(request);
  return {created:0,collaborators:roster.dispositions};
 }
 const time = Date.now();
 const owner = session.operator;
 const nativeRows = JSON.stringify(roster.fresh.map(person => [person.operator,person.email,person.name,person.created,person.member]));
 const grants = JSON.stringify(roster.fresh.flatMap(person => person.grants.map(grant => [person.member,grant.project,grant.role,person.created])));
 if (new TextEncoder().encode(grants).length > 900_000) throw new DoorError('bugsnag_roster_scope_too_large',413);
 const statements = [
  check(db,`(${request.authority.sql}) AND EXISTS(SELECT 1 FROM ik_jobs WHERE id=? AND state='completed')
   AND EXISTS(SELECT 1 FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=? AND pending_id IS NULL)
   AND NOT EXISTS(SELECT 1 FROM json_each(?) p LEFT JOIN projects n ON n.id=p.value
    LEFT JOIN spool_project_teams t ON t.project=p.value WHERE n.id IS NULL OR (t.project IS NOT NULL AND t.organization<>?))
   AND NOT EXISTS(SELECT 1 FROM ik_bugsnag_organizations WHERE organization=? AND source_id<>?)
   AND NOT EXISTS(SELECT 1 FROM json_each(?) p WHERE EXISTS(SELECT 1 FROM oa_operators WHERE email=json_extract(p.value,'$[1]'))
    OR EXISTS(SELECT 1 FROM spool_members WHERE email=json_extract(p.value,'$[1]')))`,
   ...request.authority.params??[],row.job_id,request.access.installationId,request.access.namespace,planId,projects,orgId,orgId,roster.sourceKey,nativeRows),
  ...roster.organization ? [check(db,'(SELECT COUNT(*) FROM spool_organizations)=1 AND EXISTS(SELECT 1 FROM spool_organizations WHERE id=?)',orgId)] : [
   check(db,'NOT EXISTS(SELECT 1 FROM spool_organizations)'),
   s(db,'INSERT INTO spool_organizations(id,name,created) VALUES(?,?,?)',orgId,roster.organizationName,validDate(roster.org.created_at)??time),
   // Mirror native organization setup for existing local projects. Imported
   // projects receive teams only from their own approved scope below.
   s(db,`INSERT INTO spool_project_teams SELECT p.id,?,'Default team' FROM projects p
    WHERE NOT EXISTS(SELECT 1 FROM sentry_import_targets t WHERE t.kind='project' AND t.id=p.id)`,orgId),
   s(db,"INSERT INTO spool_members VALUES(?,?,?,?,?,'admin','active',1,?)",idFor('owner',roster.org.id,owner.id),orgId,owner.id,owner.email,owner.displayName,time),
  ],
  s(db,'INSERT INTO ik_bugsnag_organizations(organization,source_id) VALUES(?,?) ON CONFLICT(organization) DO NOTHING',orgId,roster.sourceKey),
  s(db,"INSERT INTO spool_project_teams SELECT value,?,'Imported project' FROM json_each(?) WHERE true ON CONFLICT(project) DO NOTHING",orgId,projects),
  s(db,`INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) SELECT
   json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),'member','active',1,json_extract(value,'$[3]') FROM json_each(?)`,nativeRows),
  s(db,`INSERT INTO spool_members(id,organization,operator_id,email,name,role,state,version,created) SELECT
   json_extract(value,'$[4]'),?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),
   'member','active',1,json_extract(value,'$[3]') FROM json_each(?)`,orgId,nativeRows),
  s(db,`INSERT INTO spool_project_grants SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),
   json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?)`,grants),
  auditCommit(db),
 ];
 await ownerBatch(db,session,statements);
 return {created:roster.fresh.length,collaborators:(await inspectRoster(db,snapshot)).dispositions};
}

export async function bugsnagRosterBlocksUndo(db: ImportDatabase, key: string, namespace: string, planId: string) {
 return !!await db.prepare(`SELECT 1 FROM ik_door_plans p
  JOIN ik_provenance r ON r.job_id=p.job_id AND r.target_kind='project' AND r.reversed=0
  WHERE (EXISTS(SELECT 1 FROM spool_project_grants WHERE project=r.target_id)
   OR EXISTS(SELECT 1 FROM spool_service_scopes WHERE project=r.target_id)) AND p.id=? AND p.installation_id=? AND p.namespace=? LIMIT 1`).bind(planId,key,namespace).first();
}

function validDate(value: unknown) {
 const date = typeof value === 'string' ? Date.parse(value) : NaN;
 return Number.isSafeInteger(date) && date >= 0 ? date : null;
}

export async function bugsnagMoveIn(db: ImportDatabase, snapshot: DoorSnapshot, live: PersistedImport, jobState?:string) {
 const manifest = snapshot.plan.entries.find(entry => entry.source.kind === 'manifest');
 if ((manifest?.source.payload as any)?.vendor !== 'bugsnag') return undefined;
 const roster = await inspectRoster(db,snapshot);
 const people = new Map(roster.dispositions.map(item => [item.sourceId,item]));
 const targets = new Map(live.rows.map(row => [canonicalJson([row.targetKind,row.targetId]),row]));
 const owners = new Map(live.provenance.filter(p=>!p.reversed).map(p=>[canonicalJson([p.sourceIdentity,p.targetKind,p.targetId]),p]));
 function matches(target:DoorTarget) {
  const row=targets.get(canonicalJson([target.kind,target.id]));
  const owner=owners.get(canonicalJson([target.sourceIdentity,target.kind,target.id]));
  return !!row && !!owner && owner.appliedRevision===row.revision && owner.valueHash===sha256(canonicalJson(row.value))
   && owner.attachmentHash===attachmentHash(row.attachment);
 }
 const bindings = new Map(snapshot.records.map(row => [canonicalJson([row.kind,row.sourceId]),row.targets]));
 const dispositions = snapshot.plan.entries.map(entry => {
  const {kind,sourceId} = entry.source;
  if (kind === 'collaborators') {
   const person = people.get(sourceId)!;
   return {kind,...person};
  }
  const native = bindings.get(canonicalJson([kind,sourceId])) ?? [];
  const organization = kind==='manifest';
  const carried = !entry.rejection && (organization ? roster.organization?.source_id===roster.sourceKey
   : native.length>0 && native.every(matches));
  const pending = !jobState || jobState==='queued' || jobState==='applying';
  const ready = !entry.rejection && !carried && (organization ? !roster.wrongOrganization : pending && native.length>0);
  let reason = entry.rejection ?? null;
  if (!reason && organization && roster.wrongOrganization) reason='The destination roster belongs to another Bugsnag organization.';
  if (!reason && organization) {
   if (roster.organization && (roster.organization.name!==roster.organizationName || roster.organization.created!==validDate(roster.org.created_at)))
    reason='The destination organization retains its native name and creation time.';
   else if (roster.organizationName!==roster.org.name) reason='The source name was shortened or scrubbed for the native organization profile.';
   else if (validDate(roster.org.created_at)===null) reason='No valid organization creation time was exported. Activation uses the local creation time.';
  }
  if (!reason && !ready && !carried) reason=native.length?'The reviewed native record is missing, changed or reversed.'
   :entry.unmapped.find(loss=>!loss.field)?.reason ?? 'No native representation; preserved in private source custody.';
  return {kind:organization?'organization':kind,sourceId,state:carried?'carried':ready?'ready':'not_carried',reason};
 });
 const seen = new Set<string>();
 const duplicates = snapshot.plan.source.records.flatMap(({kind,sourceId,location}) => {
  const key = canonicalJson([kind,sourceId]);
  if (seen.has(key)) return [{kind,sourceId,state:'not_carried',reason:'Identical page duplicate; one native record per source ID.',location}];
  seen.add(key);
  return [];
 });
 const totals: Record<string,{ input:number; carried:number; ready:number; notCarried:number }> = Object.create(null);
 for (const row of [...dispositions,...duplicates]) {
  const total = totals[row.kind] ??= {input:0,carried:0,ready:0,notCarried:0};
  total.input++;
  if (row.state === 'active' || row.state === 'carried') total.carried++;
  else if (row.state === 'ready') total.ready++;
  else total.notCarried++;
 }
 return {totals,dispositions:[...dispositions,...duplicates]};
}
