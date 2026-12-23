import { DoorError, enableDoorAtFirstClaim } from '../../modules/import-kit/src/door/index.ts';
import { admit, enabled } from '../../modules/import-kit/src/door/admission.ts';
import { createDoorHandler } from '../../modules/import-kit/src/door/handler.ts';
import { createImportOperatorHandler } from '../../modules/import-kit/src/door/operator.ts';
import type { DoorRequest, DoorSnapshot, ImportDoorOptions, ImportDoorRawSource, ImportDoorResolvedSource, ImportDoorSource } from '../../modules/import-kit/src/door/types.ts';
import { doorFence, erasures } from '../../modules/import-kit/src/door/store.ts';
import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';
import type { ImportMapping, Json, ParsedRecord, SourceBundle, TargetRow } from '../../modules/import-kit/src/types.ts';
import { sha256, canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
import { ownerSession, ownerWrite } from '../../auth/session.server';
import { ownerClaimConfig } from '../../editor/owner-claim-config.server';
import type { ManagedBindings } from '../../editor/bindings';
import { parseSentryOrganization, mappingVersion, sourceText } from './source';
import { linkLiveIssues } from './known-errors';
import { heldRecords, nothingHeld, type Held } from './release-order';
import { organizationMapping } from './mapping';
import { sentryTargets } from './targets';
import { withImportTargets } from './catchup-targets';
import { keptResponse } from './kept-rows';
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
import { archiveAccess, noEffectHead } from './archive-authority';
import { doorRefusal } from './door-refusal';
import { doorKey } from './door-key';

/** Spool's one import pipeline: the owner's Sentry importer (owner session,
 * `/api/operator/import/*`) and Business (signed grants, `/api/rer/import/*`)
 * share Base's door, its lineage, history and undo. */
export const doorDestination = 'spool-owner';
export const sentryLimits = { maxBytes: 2 * 1024 * 1024, maxRecordBytes: 2 * 1024 * 1024, maxRecords: 1000 };
const operatorPrefix = '/api/operator/import/', grantPrefix = '/api/rer/import/', namespacePrefix = 'sentry-org:', csvPrefix = 'sentry-csv:';
const bugsnagPrefix = 'bugsnag-org:', rollbarPrefix = 'rollbar-project:';
export const sentryNamespace = (name:string) => name==='sentry'||name.startsWith(namespacePrefix)||name.startsWith(csvPrefix);
/** The sources a paired Business agent may bring under its own policy. */
export const agentNamespace = (name:string) => sentryNamespace(name)||name.startsWith(bugsnagPrefix)||name.startsWith(rollbarPrefix);
const legacyLimits = { maxBytes: 2 * 1024 * 1024, maxRecordBytes: 2 * 1024 * 1024, maxRecords: 500 };
export const importLimits = (name:string) => sentryNamespace(name) ? sentryLimits : legacyLimits;

export { doorKey };

/** One Sentry organization bundle per request: the parser checks the bundle
 * belongs to its namespace and builds the whole-bundle mapping it needs. Every
 * read of the upload parses it again from the start. */
function sentryImport(held: (records:ParsedRecord[])=>Promise<Held>, organization: string|undefined, roster?: RosterDestination): ImportDoorSource {
 let mapping: ImportMapping | undefined;
 const occurrences=new Map<string,string>();
 async function prepare(records:ParsedRecord[], digest:string) {
  if (organization !== undefined && (records[0].payload as any).organization.slug !== organization) throw new Error('Bundle organization differs from its import namespace');
  mapping=organizationMapping({records} as SourceBundle,'business:'+digest,'sentry',undefined,await held(records),roster);
 }
 return {
  indexedLineage:true,
  async parse(value, index) {
   if (index !== 0) throw new Error('One Sentry organization bundle required');
   const records = parseSentryOrganization(value);
   // The operation key Business imports have always used: one bundle, one set of occurrence ids.
   await prepare(records,sha256(canonicalJson(value)));
   return records;
  },
  async prepareRetainedSource(plan,bundleSha256) {
   // The original JSON was intentionally withheld. Reuse occurrence IDs
   // witnessed by its reviewed effects while rebuilding the mapper from safe records.
   for(const entry of plan.entries)for(const effect of entry.effects)if(effect.targetKind==='event') {
    const occurrence=(effect.value as {native?:{occurrence?:unknown}}).native?.occurrence;
    if(typeof occurrence==='string')occurrences.set(entry.source.sourceId,occurrence);
   }
   await prepare(plan.source.records,bundleSha256);
  },
  mapping: { version: mappingVersion, map(record) {
   if (!mapping) throw new Error('Sentry bundle required');
   const result=mapping.map(record), occurrence=occurrences.get(record.sourceId);
   if(!occurrence)return result;
   return {...result,effects:result.effects.map(effect=>{
    if(effect.targetKind!=='event')return effect;
    const value=effect.value as {native:Record<string,Json>};
    return {...effect,value:{...value,native:{...value.native,occurrence}}};
   })};
  } },
 };
}

function sentryCsv(held: (records:ParsedRecord[])=>Promise<Held>, organization: string): ImportDoorRawSource {
 let mapping: ImportMapping | undefined;
 return {
  indexedLineage:true,
  format:'raw',
  async readRaw(upload) {
   const text=new TextDecoder('utf-8',{fatal:true}).decode(upload.bytes);
   const exportJson=parseSentryExploreCsv(text,organization);
   const records=parseSentryOrganization(exportJson,true);
   mapping=organizationMapping({records} as SourceBundle,'business:'+upload.sha256,'sentry',undefined,await held(records));
   return records;
  },
  mapping:{version:mappingVersion,map(record){
   if(!mapping)throw new Error('Sentry Errors CSV required');
   return mapping.map(record);
  }},
 };
}

/** An erased project's file cannot tell which of its other records were that
 * project's too, so a file that still holds an erased record is refused whole. */
const refuseErasedSource = ():never => { throw new DoorError('source_erased',409); };
export async function importSource(...named: Parameters<typeof namedSource>): Promise<ImportDoorResolvedSource | null> {
 const source = await namedSource(...named);
 return source && {...source,withoutErased:refuseErasedSource};
}

/** The server-owned allow-list: `sentry-org:<organization slug>`, plus every
 * namespace this installation's door already holds, so earlier imports keep
 * their status, reconcile, undo and catch-up. Anything else is refused. */
async function namedSource(db: D1Database, key: string, name: string, action?: string, ownerEmail?: string): Promise<ImportDoorResolvedSource | null> {
 // RER's Business export names the vendor: one `sentry` namespace per installation.
 const imported = (vendor?:'bugsnag') => async (records:readonly ParsedRecord[]) => ['plan','archive','restore-check'].includes(action??'')
  ? heldRecords(db,key,name,records,action==='plan',vendor) : nothingHeld;
 if (name === 'bugsnag') return bugsnagImport(undefined,imported('bugsnag'));
 if (name.startsWith(bugsnagPrefix)) {
  try { return bugsnagImport(sourceText(name.slice(bugsnagPrefix.length),'organization'),imported('bugsnag')); } catch { return null; }
 }
 if (name.startsWith(rollbarPrefix)) {
  try { return rollbarSource(rollbarId(name.slice(rollbarPrefix.length))); } catch { return null; }
 }
 const roster = ownerEmail && ['plan','archive','restore-check'].includes(action??'') ? await rosterDestination(db,ownerEmail) : undefined;
 if (name === 'sentry') return sentryImport(imported(),undefined,roster);
 if (name.startsWith(csvPrefix)) {
  let organization: string;
  try { organization=sourceText(name.slice(csvPrefix.length),'organization'); } catch { return null; }
  return sentryCsv(imported(),organization);
 }
 if (name.startsWith(namespacePrefix)) {
  let organization: string;
  try { organization = sourceText(name.slice(namespacePrefix.length), 'organization'); } catch { return null; }
  return sentryImport(imported(),organization,roster);
 }
 const held = await db.prepare('SELECT 1 FROM ik_door_namespaces WHERE installation_id=? AND namespace=?').bind(key, name).first();
 return held ? sentryImport(imported(),undefined) : null;
}

async function activeOwner(db: D1Database) {
 return db.prepare("SELECT id,email FROM oa_operators WHERE role='owner' AND status='active' ORDER BY id LIMIT 1").first<{ id: string; email: string }>();
}

/** A real owner read admission for the same runtime and erasure fence as the
 * operator door. Used by both the existing history and per-plan reads. */
export async function ownerReadRequest(env:ManagedBindings, session:OwnerSession, key:string, namespace:string, source?:ImportDoorResolvedSource):Promise<DoorRequest> {
 const resolved = source ?? await importSource(env.DB,key,namespace);
 if (!resolved) throw new DoorError('unknown_import_source',400);
 const limits = importLimits(namespace);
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
 const installation=key ?? await doorKey(env);
 const approved={sql:`EXISTS(SELECT 1 FROM bs_settings b JOIN agent_door_state a ON a.id=1
   JOIN oa_bootstrap c ON c.singleton=1 JOIN oa_operators o ON o.id=c.claim_id AND o.role='owner' AND o.status='active'
   WHERE b.singleton=1 AND b.stopped=0 AND b.owner_id IS NOT NULL
    AND json_extract(b.document,'$.business')=json_extract(a.envelope,'$.business')
    AND json_type(a.envelope,'$.document')='object' AND json_extract(a.envelope,'$.exp')>unixepoch()
    AND (NOT EXISTS(SELECT 1 FROM agent_door_effect_head WHERE id=1) OR
     (json_extract(a.envelope,'$.sub')=? AND json_extract(a.envelope,'$.paused')=0 AND a.local_paused=0
      AND EXISTS(SELECT 1 FROM json_each(a.envelope,'$.effect_adoption.surfaces') WHERE value='spool.import.stage.sentry-history'))))`,params:[installation]};
 if (!(await env.DB.prepare(`SELECT 1 WHERE NOT EXISTS(
  SELECT 1 FROM ik_door_settings WHERE installation_id=?) AND ${approved.sql}`).bind(installation,...approved.params).first())) return;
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
 const action=new URL(request.url).pathname.slice(grantPrefix.length);
 // An action-scoped token carries no /2 actor, consent or reviewed loss decision.
 // With an effect head only a running pairing may retain or inspect archive bytes.
 const archive=action==='archive' || action==='restore-check';
 const access=archive?await archiveAccess(env,key):{guard:{sql:noEffectHead},namespace:undefined};
 const options:ImportDoorOptions={ database: env.DB, targets: sentryTargets, claim, installationId: key,setting: env.RER_IMPORT_DOOR,grantAllowedWhen:access.guard,
  ownerPrincipalId: owner.id, destination: doorDestination, format: 'json', limits,
  source: namespace => access.namespace && access.namespace!==namespace ? null : importSource(env.DB,key,namespace,action,owner.email) };
 return createDoorHandler(grantPrefix,env.DB,(incoming,action,database)=>admit({...options,database},incoming,action),
  async(request,input)=>{
   const admitted=withImportTargets(request,request.access.action,input.planId);
   if (admitted.access.action==='archive') {
    // The old archive reader normally discards a tombstoned upload. Its /2
    // archive grant can only append a copy. Prove input custody after the batch.
    return {...admitted,authority:{sql:`(${admitted.authority.sql}) AND (${noEffectHead} OR EXISTS(
     SELECT 1 FROM ik_door_uploads u WHERE u.id=? AND u.installation_id=? AND u.namespace=?
      AND u.total_chunks=(SELECT count(*) FROM ik_door_chunks c WHERE c.upload_id=u.id)))`,
     params:[...admitted.authority.params??[],typeof input.uploadId==='string'?input.uploadId:'',key,admitted.access.namespace]}};
   }
   if (admitted.access.action!=='undo' || typeof input.planId!=='string') return admitted;
   const fence=await undoPreflight(admitted,input.planId);
   return fence?{...admitted,authority:{sql:`(${admitted.authority.sql}) AND (${fence.sql})`,
    params:[...admitted.authority.params??[],...fence.params??[]]}}:admitted;
  },async(database,incoming,action)=>Object.keys(claim.publicKeys??{}).length>0 && await enabled({...options,database},incoming,action))(request);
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
 let reportRows: TargetRow[]|undefined;
 let witnessed: Readonly<DoorSnapshot>|undefined;
 const continuation=action==='reconcile' && (await request.clone().json<{cursor?:string}>().catch(()=>null))?.cursor !== undefined;
 if (action==='undo') {
  const input=await request.clone().json().catch(()=>null) as any;
  if(typeof input?.planId==='string') {
   try { undoFence=await undoPreflight(read,input.planId); }
   catch (error) {
    if(error instanceof DoorError)return Response.json(doorRefusal(error),{status:error.status,headers:{'Cache-Control':'no-store'}});
    throw error;
   }
  }
 }
 const planId = action==='apply' ? (await request.clone().json<{planId?:unknown}>().catch(()=>null))?.planId : undefined;
 const response = await createImportOperatorHandler({ database: env.DB, targets: withImportTargets(read,action,planId).options.targets, installationId: key, appOrigin: env.AUTH_ORIGIN,
  ownerEmail: owner.email, ownerPrincipalId: owner.id, namespace: name, destination: doorDestination, format: 'json', limits:read.options.limits, ...source,
  observeReportRows: rows=>{if(source.indexedLineage)reportRows=rows},
  observePlanSnapshot: snapshot=>{witnessed=snapshot},
  authorize: async () => undoFence?{sql:`(${predicate.sql}) AND (${undoFence.sql})`,params:[...predicate.params??[],...undoFence.params??[]]}:predicate })(request);
 if (!response) return response;
 try { return await ownerReadResponse(read,response,action,reportRows,continuation,witnessed); }
 catch (error) {
  return Response.json(error instanceof DoorError ? doorRefusal(error) : {error:'import_door_conflict'},
   {status:error instanceof DoorError ? error.status : 409,headers:{'Cache-Control':'no-store'}});
 }
}

export async function importDoorResponse(request: Request, env: ManagedBindings) {
 const path = new URL(request.url).pathname;
 const action=path.split('/').at(-1);
 const kid=path.startsWith(grantPrefix)?delegatedToken(request):null;
 const answered = path.startsWith(grantPrefix) ? await (kid ? delegatedImport(request,env,kid) : grantResponse(request,env)) : path.startsWith(operatorPrefix) ? await operatorResponse(request, env) : null;
 const response = answered && await keptResponse(env.DB,answered,action);
 // Imported issues take short IDs in first-seen order; issues an undo removed release theirs (TEAM-004).
 if (response?.ok && request.method === 'POST' && (action==='apply'||action==='undo')) {
  if (!kid) await ensureShortIds(env.DB);
  const {job}=await response.clone().json<{job?:{state:string}}>();
  if (job && ['completed','undone','rolled_back'].includes(job.state)) await linkLiveIssues(env.DB);
 }
 return response;
}
