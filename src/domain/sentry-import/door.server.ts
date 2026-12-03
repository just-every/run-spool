import { DoorError, enableDoorAtFirstClaim } from '../../modules/import-kit/src/door/index.ts';
import { admit, enabled } from '../../modules/import-kit/src/door/admission.ts';
import { createDoorHandler } from '../../modules/import-kit/src/door/handler.ts';
import { createImportOperatorHandler } from '../../modules/import-kit/src/door/operator.ts';
import type { DoorRequest, ImportDoorOptions, ImportDoorRawSource, ImportDoorResolvedSource, ImportDoorSource } from '../../modules/import-kit/src/door/types.ts';
import { doorFence, erasures } from '../../modules/import-kit/src/door/store.ts';
import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';
import type { ImportMapping, SourceBundle } from '../../modules/import-kit/src/types.ts';
import { sha256, canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
import { ownerSession, ownerWrite } from '../../auth/session.server';
import { ownerClaimConfig } from '../../editor/owner-claim-config.server';
import type { ManagedBindings } from '../../editor/bindings';
import { parseSentryOrganization, mappingVersion, sourceText } from './source';
import { heldRecords, nothingHeld, type Held } from './release-order';
import { organizationMapping } from './mapping';
import { sentryTargets } from './targets';
import { ownerImportPredicate } from './context';
import { ensureShortIds } from '../short-ids/assign';
import type { OwnerSession } from '../owner-authority';
import { bugsnagImport } from '../bugsnag-import/door';
import { ownerReadResponse, undoPreflight } from './owner-reads.server';
import { rollbarSource } from '../rollbar-import/door.ts';
import { sourceId as rollbarId } from '../rollbar-import/identity.ts';
import { rosterDestination, type RosterDestination } from './roster-plan';
import { parseSentryExploreCsv } from './explore-csv';
import { delegatedImport, delegatedToken } from './delegated-import.server';

/** Spool's one import pipeline: the owner's Sentry importer (owner session,
 * `/api/operator/import/*`) and Business (signed grants, `/api/rer/import/*`)
 * share Base's door, its lineage, history and undo. */
export const doorDestination = 'spool-owner';
export const sentryLimits = { maxBytes: 2 * 1024 * 1024, maxRecordBytes: 2 * 1024 * 1024, maxRecords: 1000 };
const operatorPrefix = '/api/operator/import/', grantPrefix = '/api/rer/import/', namespacePrefix = 'sentry-org:', csvPrefix = 'sentry-csv:';
export const sentryNamespace = (name:string) => name==='sentry'||name.startsWith(namespacePrefix)||name.startsWith(csvPrefix);
const legacyLimits = { maxBytes: 2 * 1024 * 1024, maxRecordBytes: 2 * 1024 * 1024, maxRecords: 500 };

/** The permanent door key for settings, lineage and history. The first key an
 * installation stored stays; before that it is RER's owner-claim installation
 * id when one is configured, otherwise Spool's fixed key. */
export async function doorKey(env: ManagedBindings): Promise<string> {
 const stored = await env.DB.prepare('SELECT installation_id FROM ik_door_settings ORDER BY rowid LIMIT 1').first<{ installation_id: string }>();
 return stored?.installation_id ?? (env.RER_OWNER_CLAIM_INSTALLATION_ID?.trim() || 'spool');
}

/** One Sentry organization bundle per request: the parser checks the bundle
 * belongs to its namespace and builds the whole-bundle mapping it needs. Every
 * read of the upload parses it again from the start. */
function sentryImport(held: Held, organization: string|undefined, roster: RosterDestination|undefined, occupied:ReadonlySet<string>): ImportDoorSource {
 let mapping: ImportMapping | undefined;
 return {
  parse(value, index) {
   if (index !== 0) throw new Error('One Sentry organization bundle required');
   const records = parseSentryOrganization(value);
   if (organization !== undefined && (records[0].payload as any).organization.slug !== organization) throw new Error('Bundle organization differs from its import namespace');
   // The operation key Business imports have always used: one bundle, one set of occurrence ids.
   mapping = organizationMapping({ records } as SourceBundle, 'business:' + sha256(canonicalJson(value)), 'sentry', undefined, held, roster, occupied);
   return records;
  },
  mapping: { version: mappingVersion, map(record) {
   if (!mapping) throw new Error('Sentry bundle required');
   return mapping.map(record);
  } },
 };
}

function sentryCsv(held: Held, organization: string, occupied: ReadonlySet<string>): ImportDoorRawSource {
 let mapping: ImportMapping | undefined;
 return {
  format:'raw',
  readRaw(upload) {
   const text=new TextDecoder('utf-8',{fatal:true}).decode(upload.bytes);
   const exportJson=parseSentryExploreCsv(text,organization);
   const records=parseSentryOrganization(exportJson,true);
   mapping=organizationMapping({records} as SourceBundle,'business:'+upload.sha256,'sentry',undefined,held,undefined,occupied);
   return records;
  },
  mapping:{version:mappingVersion,map(record){
   if(!mapping)throw new Error('Sentry Errors CSV required');
   return mapping.map(record);
  }},
 };
}

/** The server-owned allow-list: `sentry-org:<organization slug>`, plus every
 * namespace this installation's door already holds, so earlier imports keep
 * their status, reconcile, undo and catch-up. Anything else is refused. */
export async function importSource(db: D1Database, key: string, name: string, action?: string, ownerEmail?: string): Promise<ImportDoorResolvedSource | null> {
 // RER's Business export names the vendor: one `sentry` namespace per installation.
 if (name === 'bugsnag') return bugsnagImport();
 if (name.startsWith('bugsnag-org:')) {
  try { return bugsnagImport(sourceText(name.slice('bugsnag-org:'.length),'organization')); } catch { return null; }
 }
 if (name.startsWith('rollbar-project:')) {
  try { return rollbarSource(rollbarId(name.slice('rollbar-project:'.length))); } catch { return null; }
 }
 const imported = async () => action === 'plan' || action === 'archive' || action === 'restore-check' ? heldRecords(db, key, name) : nothingHeld;
 const roster = ownerEmail && ['plan','archive','restore-check'].includes(action??'') ? await rosterDestination(db,ownerEmail) : undefined;
 const occupied = async () => {
   if (action!=='plan') return new Set<string>();
   const rows=await db.prepare(`SELECT id FROM projects n WHERE id GLOB 'sentry-*' AND NOT EXISTS(
    SELECT 1 FROM ik_provenance v JOIN ik_door_plans p ON p.job_id=v.job_id
    WHERE p.installation_id=? AND p.namespace=? AND v.target_kind='project' AND v.target_id=n.id AND v.reversed=0)`)
    .bind(key,name).all<{id:string}>();
   return new Set(rows.results.map(row=>row.id));
 };
 if (name === 'sentry') return sentryImport(await imported(),undefined,roster,await occupied());
 if (name.startsWith(csvPrefix)) {
  let organization: string;
  try { organization=sourceText(name.slice(csvPrefix.length),'organization'); } catch { return null; }
  return sentryCsv(await imported(),organization,await occupied());
 }
 if (name.startsWith(namespacePrefix)) {
  let organization: string;
  try { organization = sourceText(name.slice(namespacePrefix.length), 'organization'); } catch { return null; }
  return sentryImport(await imported(),organization,roster,await occupied());
 }
 const held = await db.prepare('SELECT 1 FROM ik_door_namespaces WHERE installation_id=? AND namespace=?').bind(key, name).first();
 return held ? sentryImport(await imported(),undefined,undefined,await occupied()) : null;
}

async function activeOwner(db: D1Database) {
 return db.prepare("SELECT id,email FROM oa_operators WHERE role='owner' AND status='active' ORDER BY id LIMIT 1").first<{ id: string; email: string }>();
}

/** A real owner read admission for the same runtime and erasure fence as the
 * operator door. Used by both the existing history and per-plan reads. */
export async function ownerReadRequest(env:ManagedBindings, session:OwnerSession, key:string, namespace:string, source?:ImportDoorResolvedSource):Promise<DoorRequest> {
 const resolved = source ?? await importSource(env.DB,key,namespace);
 if (!resolved) throw new DoorError('unknown_import_source',400);
 const limits = sentryNamespace(namespace) ? sentryLimits : legacyLimits;
 const epoch = await erasures(env.DB,doorDestination), owner = ownerImportPredicate(session), fence = doorFence(key,namespace,doorDestination,epoch);
 return {options:{database:env.DB,targets:sentryTargets,ownerPrincipalId:session.operator.id,destination:doorDestination,limits,format:'json',...resolved},
  authority:{sql:`(${owner.sql}) AND (${fence.sql})`,params:[...owner.params,...fence.params ?? []]},via:'operator',epoch,
  access:{action:'status',installationId:key,email:session.operator.email,namespace,maxBytes:limits.maxBytes,maxChunks:1024,maxRecords:limits.maxRecords}};
}

/** Business-provisioned installs carry `RER_IMPORT_DOOR=on` from the owner's
 * approved plan; self-host `rer deploy` never sets it. There the owner's first
 * claim opens the Business door. This runs after every claim answer, owner
 * sign-in or session start and the owner's own import, so a failure between the
 * claim's commit and this one heals on the next owner path. Base creates the
 * settings row enabled only while none exists: a later claim changes nothing and
 * a door the owner turned off stays off. Before an owner exists nothing is written. */
export async function openDoorAtClaim(env: ManagedBindings): Promise<void> {
 if (env.RER_IMPORT_DOOR !== 'on') return;
 const ownerExists = { sql: "EXISTS(SELECT 1 FROM oa_operators WHERE role='owner' AND status='active')", params: [] };
 try { await enableDoorAtFirstClaim(env.DB, await doorKey(env), ownerExists); }
 catch (error) { if (!(error instanceof DoorError && error.code === 'owner_required')) throw error; }
}

/** Completing the approved Business pairing records the same visible switch
 * as provisioning. A previously recorded on or off choice has precedence. */
export async function openDoorAtBusinessApproval(env: ManagedBindings, key?: string) {
 const approved={sql:`EXISTS(SELECT 1 FROM bs_settings b JOIN agent_door_state a ON a.id=1
   JOIN oa_bootstrap c ON c.singleton=1 JOIN oa_operators o ON o.id=c.claim_id AND o.role='owner' AND o.status='active'
   WHERE b.singleton=1 AND b.stopped=0 AND b.owner_id IS NOT NULL
    AND json_extract(b.document,'$.business')=json_extract(a.envelope,'$.business')
    AND json_type(a.envelope,'$.document')='object' AND json_extract(a.envelope,'$.exp')>unixepoch())`};
 const installation=key ?? await doorKey(env);
 if (!(await env.DB.prepare(`SELECT 1 WHERE NOT EXISTS(
  SELECT 1 FROM ik_door_settings WHERE installation_id=?) AND ${approved.sql}`).bind(installation).first())) return;
 try { await enableDoorAtFirstClaim(env.DB,installation,approved); }
 catch (error) { if (!(error instanceof DoorError && error.code==='owner_required')) throw error; }
}

/** Older signed Business grants keep their action-specific authorization and
 * share strict undo preflight with the paired agent and owner. */
async function grantResponse(request: Request, env: ManagedBindings) {
 let claim;
 try { claim = ownerClaimConfig(env); } catch { return Response.json({ error: 'not_found' }, { status: 404 }); }
 const owner = await env.DB.prepare("SELECT id,email FROM oa_operators WHERE role='owner' AND status='active' AND email=?").bind(claim.expectedEmail).first<{ id: string; email: string }>();
 if (!owner) return Response.json({ error: 'not_found' }, { status: 404 });
 const key = await doorKey(env);
 const name=request.headers.get('Authorization');
 // Choose a bounded source quota only. Base still verifies the signature, owner, exact namespace and every action.
 let sentry=false;try{const payload=JSON.parse(Buffer.from(name?.split('.')[1]??'', 'base64url').toString());sentry=typeof payload.namespace==='string'&&sentryNamespace(payload.namespace)}catch{}
 const limits=sentry?sentryLimits:legacyLimits;
 const options:ImportDoorOptions={ database: env.DB, targets: sentryTargets, claim, installationId: key,
  ownerPrincipalId: owner.id, destination: doorDestination, format: 'json', limits,
  source: namespace => importSource(env.DB, key, namespace, new URL(request.url).pathname.slice(grantPrefix.length),owner.email) };
 return createDoorHandler(grantPrefix,env.DB,(incoming,action,database)=>admit({...options,database},incoming,action),
  async(admitted,input)=>{
   if (admitted.access.action!=='undo' || !sentryNamespace(admitted.access.namespace) || typeof input.planId!=='string') return admitted;
   const fence=await undoPreflight(admitted,input.planId);
   return fence?{...admitted,authority:{sql:`(${admitted.authority.sql}) AND (${fence.sql})`,
    params:[...admitted.authority.params??[],...fence.params??[]]}}:admitted;
  },database=>Object.keys(claim.publicKeys??{}).length>0?enabled({...options,database}):Promise.resolve(false))(request);
}

/** The owner's own imports: the current owner session, same-origin writes. */
async function operatorResponse(request: Request, env: ManagedBindings) {
 const session = await ownerSession(request, env), owner = await activeOwner(env.DB);
 const predicate: D1Sql | null = session && ownerWrite(request, env) ? ownerImportPredicate(session) : null;
 if (!owner || !predicate) return Response.json({ error: 'owner_required' }, { status: 401 });
 const name = request.headers.get('X-Import-Source') ?? '', key = await doorKey(env);
 const action = new URL(request.url).pathname.slice(operatorPrefix.length);
 const source = await importSource(env.DB, key, name, action);
 if (!source) return Response.json({ error: 'unknown_import_source' }, { status: 400 });
 await openDoorAtClaim(env);
 const read = await ownerReadRequest(env,session!,key,name,source);
 let undoFence: D1Sql | null = null;
 if (action==='undo' && (name.startsWith('rollbar-project:')||sentryNamespace(name))) {
  const input=await request.clone().json().catch(()=>null) as any;
  if(typeof input?.planId==='string') {
   try { undoFence=await undoPreflight(read,input.planId); }
   catch (error) {
    if(error instanceof DoorError)return Response.json({error:error.code},{status:error.status,headers:{'Cache-Control':'no-store'}});
    throw error;
   }
  }
 }
 const response = await createImportOperatorHandler({ database: env.DB, targets: sentryTargets, installationId: key, appOrigin: env.AUTH_ORIGIN,
  ownerEmail: owner.email, ownerPrincipalId: owner.id, namespace: name, destination: doorDestination, format: 'json', limits:read.options.limits, ...source,
  authorize: async () => undoFence?{sql:`(${predicate.sql}) AND (${undoFence.sql})`,params:[...predicate.params??[],...undoFence.params??[]]}:predicate })(request);
 if (!response) return response;
 try { return await ownerReadResponse(read,response,action); }
 catch (error) {
  return Response.json({error:error instanceof DoorError ? error.code : 'import_door_conflict'},
   {status:error instanceof DoorError ? error.status : 409,headers:{'Cache-Control':'no-store'}});
 }
}

export async function importDoorResponse(request: Request, env: ManagedBindings) {
 const path = new URL(request.url).pathname;
 const action=path.split('/').at(-1);
 const kid=path.startsWith(grantPrefix)?delegatedToken(request):null;
 const response = path.startsWith(grantPrefix) ? await (kid ? delegatedImport(request,env,kid) : grantResponse(request,env)) : path.startsWith(operatorPrefix) ? await operatorResponse(request, env) : null;
 // Imported issues take short IDs in first-seen order; issues an undo removed release theirs (TEAM-004).
 if (response?.ok && request.method === 'POST' && (action==='apply'||action==='undo')) await ensureShortIds(env.DB);
 return response;
}
