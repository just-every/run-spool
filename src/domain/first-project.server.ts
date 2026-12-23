import type { Bindings } from '../auth/bindings';
import { displayName } from '../modules/operator-auth/accounts/admin.mjs';
import { AuthError } from '../modules/operator-auth/index.mjs';
import type { AgentAuthority } from './agent-door/native-authority';
import { destinations } from './alerts/destinations.server';
import { ownerMailbox } from './alerts/owner-mailbox';
import { auditedBatch } from './audit/context';
import { auditActor, auditSubject } from './audit/identity';
import { mintedByCurrentPerson } from './credential-fence';
import { newOrganization } from './members/create-organization';
import { check, fields, name } from './members/input';
import { s } from './members/model';
import { browserOrigin } from './origins';
import { ownerBatch } from './owner-authority';
import { identity } from './privacy';
import { projectDsn } from './sentry/dsn';
import { registrationStatements } from './sentry-cli/release';
import { releaseIdentity } from './releases/identity';
import { initialPolicy, initialPolicyStatement } from './first-project-policy.server';
import { keyStatements, newProject } from './project-create';

type Owner = { id: string; version: number; email: string; displayName: string };

export function needsOwnerAlert(env: Bindings, project: string) {
 return !destinations(env).some(destination => destination.project === project);
}

// Only the public digest crosses the installer/agent door. The application
// keeps the original 32-byte random key. Spool never needs to return it.
export function projectAnswers(input: Record<string,unknown>) {
 fields(input,['workspace','projectId','name','ingestKeySha256','website','release','build','ownerName']);
 if (typeof input.ingestKeySha256 !== 'string' || !/^[0-9a-f]{64}$/.test(input.ingestKeySha256)) throw new AuthError('invalid_ingest_key_sha256',400);
 const project = identity(input.projectId,'project');
 if (project === '.' || project === '..') throw new AuthError('invalid_project_id',400);
 return {
  workspace: name(input.workspace), project, label: name(input.name),
  origin: input.website ? browserOrigin(input.website) : null, digest: input.ingestKeySha256,
  release: releaseIdentity(identity(input.release ?? '1.0.0','release')), build: identity(input.build ?? 'local','build'),
  ownerName: input.ownerName === undefined ? undefined : displayName(input.ownerName),
 };
}

/** What an application still needs: the caller made the ingest key, so only the caller can put it in the DSN. */
async function connection(env: Bindings, project: string, name: string, created: boolean) {
 const dsn = new URL(await projectDsn(env.DB,env.AUTH_ORIGIN,project,'key'));
 return {id:project,name,created,sentryDsn:`${dsn.protocol}//<ingest key>@${dsn.host}${dsn.pathname}`};
}

export async function connectProject(env: Bindings, answers: ReturnType<typeof projectAnswers>, owner: Owner, agent?: AgentAuthority, policy?: ReturnType<typeof initialPolicy>) {
 const {workspace,project,label,origin,digest,release,build} = answers;
 const ownerName = answers.ownerName ?? owner.displayName;
 const db = env.DB;
 const org = await db.prepare('SELECT id,name FROM spool_organizations LIMIT 1').first<{id:string;name:string}>();
 const rename = ownerName !== owner.displayName;
 if (org && rename && owner.displayName !== 'Owner') throw new AuthError('setup_owner_name_conflict',409);
 if (org && org.name !== workspace) throw new AuthError('workspace_conflict',409);
 const existing = await db.prepare(`SELECT name,EXISTS(SELECT 1 FROM credentials WHERE project=projects.id) keyed,
  EXISTS(SELECT 1 FROM alert_rules WHERE project=projects.id) alerting FROM projects WHERE id=?`).bind(project).first<{name:string;keyed:number;alerting:number}>();
 // A project with no key on record was agent-created, imported or restored.
 // Its first connection finishes it; any key, live or retired, is a retry.
 const unconnected = !!agent && !!existing && !existing.keyed;
 if (unconnected && existing.name !== label) throw new AuthError('project_conflict',409);
 if (unconnected && await db.prepare('SELECT 1 FROM credentials WHERE hash=?').bind(digest).first()) throw new AuthError('key_conflict',409);
 if (existing && !unconnected) {
  // A retry never reactivates a retired key or restores a removed origin.
  const same = org && existing.name === label && await db.prepare(`SELECT 1 FROM credentials
   JOIN spool_project_teams t ON t.project=credentials.project
   WHERE credentials.project=? AND hash=? AND kind='ingest' AND revoked IS NULL AND ${mintedByCurrentPerson}
   AND credentials.minted_by=? AND t.organization=? AND EXISTS(SELECT 1 FROM release_builds WHERE project=? AND release=? AND build=? AND registered=1)
   AND (? IS NULL OR EXISTS(SELECT 1 FROM browser_origins WHERE project=? AND origin=?))`)
   .bind(project,digest,owner.id,org.id,project,release,build,origin===env.AUTH_ORIGIN?null:origin,project,origin).first();
  if (!same) throw new AuthError('project_conflict',409);
  return connection(env,project,label,false);
 }
 if (!unconnected && await db.prepare('SELECT 1 FROM projects LIMIT 1').first()) throw new AuthError('first_project_already_exists',409);
 const statements = [
  unconnected ? check(db,'EXISTS(SELECT 1 FROM projects WHERE id=? AND name=?) AND NOT EXISTS(SELECT 1 FROM credentials WHERE project=?)',project,label,project)
   : check(db,'NOT EXISTS(SELECT 1 FROM projects)'),
  check(db, "EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND version=? AND email=? AND display_name=? AND role='owner' AND status='active')", owner.id,owner.version,owner.email,owner.displayName),
  check(db, "NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete')"),
 ];
 if (rename) {
  statements.push(s(db,'UPDATE oa_operators SET display_name=? WHERE id=?',ownerName,owner.id));
  if (org) statements.push(s(db,'UPDATE spool_members SET name=? WHERE organization=? AND operator_id=?',ownerName,org.id,owner.id));
 }
 if (org) statements.push(check(db,'EXISTS(SELECT 1 FROM spool_organizations WHERE id=? AND name=?)',org.id,workspace));
 else statements.push(...newOrganization(db, crypto.randomUUID(), workspace, {...owner,displayName:ownerName}, Date.now()));
 // A signed Business connection uses native sponsor authority even in preview.
 const prepared = unconnected ? keyStatements(db,project,'ingest',digest,owner,false,Date.now())
  : (await newProject(db,{id:project,name:label},digest,owner,!agent && env.AUTH_LOCAL==='true')).statements;
 statements.push(...prepared, ...registrationStatements(db,project,release,build,Date.now()));
 if (needsOwnerAlert(env, project) && !existing?.alerting) {
  const destination = `ui-${crypto.randomUUID()}`, time = Date.now();
  statements.push(
   s(db, 'INSERT INTO alert_destinations(id,project,label,recipient,created) VALUES(?,?,?,?,?)',
    destination, project, 'Installation owner', ownerMailbox, time),
   s(db, `INSERT INTO alert_rules(id,project,revision,name,enabled,channel,destination,kinds,window_ms,threshold,created,updated)
    VALUES(?,?,1,'Email the owner about new errors',1,'mail',?,'["new_issue"]',300000,10,?,?)`,
    crypto.randomUUID(), project, destination, time, time),
  );
 }
 if (origin && origin !== env.AUTH_ORIGIN) statements.push(s(db,'INSERT INTO browser_origins VALUES(?,?,?) ON CONFLICT(project,origin) DO NOTHING',project,origin,Date.now()));
 if (agent) await ownerBatch(db,agent,statements);
 else {
  if (policy) statements.push(await initialPolicyStatement(db,policy));
  const actor = await auditActor(db,{kind:'service',authority:'installation setup'});
  const subject = await auditSubject(db,'installation','installation');
  await auditedBatch(db,[...statements,db.prepare('DELETE FROM spool_authority_guards')],{actor,subject,action:'project.create',projectLabel:null});
 }
 return connection(env,project,label,!unconnected);
}

export function configuredProject(env: Bindings) {
 const projectInput = env.FIRST_PROJECT_ID || env.FIRST_PROJECT_NAME || env.FIRST_PROJECT_INGEST_SHA256 ||
  env.FIRST_PROJECT_WEBSITE || env.FIRST_PROJECT_RELEASE || env.FIRST_PROJECT_BUILD || env.SPOOL_AGENT_POLICY;
 // A company name can be supplied before there is an application to connect.
 if (!projectInput) return null;
 return {answers:projectAnswers({
  workspace:env.WORKSPACE_NAME!, projectId:env.FIRST_PROJECT_ID!, name:env.FIRST_PROJECT_NAME!,
  ingestKeySha256:env.FIRST_PROJECT_INGEST_SHA256!, website:env.FIRST_PROJECT_WEBSITE, ownerName:env.OWNER_NAME || undefined,
  release:env.FIRST_PROJECT_RELEASE || undefined, build:env.FIRST_PROJECT_BUILD || undefined,
 }), policy:initialPolicy(env)};
}

export async function applyProjectAnswers(env: Bindings, setup: NonNullable<ReturnType<typeof configuredProject>>) {
 // The native claim establishes the owner. Neither a request parameter nor a
 // Business email is allowed to select or replace that identity.
 const owner = await env.DB.prepare(`SELECT o.id,o.email,o.display_name AS displayName,o.version FROM oa_bootstrap b
  JOIN oa_operators o ON o.id=b.claim_id WHERE b.singleton=1 AND o.email=? AND o.role='owner' AND o.status='active'`).bind(env.OWNER_EMAIL.trim().toLowerCase()).first<Owner>();
 if (!owner) throw new AuthError('setup_owner_changed',409);
 return connectProject(env,setup.answers,owner,undefined,setup.policy);
}
