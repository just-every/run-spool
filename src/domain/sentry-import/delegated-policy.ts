import { authenticate } from '../../modules/agent-door/credentials.ts';
import { admit } from '../../modules/agent-door/admission.ts';
import type { Admission } from '../../modules/agent-door/credentials.ts';
import { callTool } from '../../modules/agent-door/pipeline.ts';
import { audit, decidePolicy, newAudit, policySeed, recordDecision, usage, usageToday, type Evidence } from '../../modules/agent-door/audit.ts';
import { acquireDecision, releaseDecision, removeUsage, startExecution } from '../../modules/agent-door/counting.ts';
import { effectIdentity, usesEffects } from '../../modules/agent-door/effect-admission.ts';
import type { EffectGuard } from '../../modules/agent-door/effect-types.ts';
import { ToolRefusal } from '../../modules/agent-door/errors.ts';
import { revoked } from '../../modules/agent-door/execution.ts';
import { decisionDocument, grantMatchesPolicy } from '../../modules/agent-door/legacy-policy.ts';
import { CATALOGUE, CATALOGUE_V2 } from '../../modules/agent-door/policy/catalogue.ts';
import { policyRefusal, policyState } from '../../modules/agent-door/policy-store.ts';
import { registry } from '../../modules/agent-door/registry.ts';
import { receiverFence } from '../../modules/agent-door/receiver-qualification.ts';
import { openReview } from '../../modules/agent-door/reviews.ts';
import type { ClassAndFacts, PolicyState, Principal, Runtime } from '../../modules/agent-door/types.ts';
import { DoorError, type DoorAction } from '../../modules/import-kit/src/door/protocol.ts';
import { canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';
import { importsClosed, importSwitch } from '../../modules/owner-claim/import-switch.mjs';
import type { ManagedBindings } from '../../editor/bindings';
import { agentTrust, spoolAgentOptions } from '../agent-door/index.server';
import { importCounted, importYes, importApprovalTool, importRequestKey, type HeldImport } from './import-approval';
import { auditActor } from '../audit/identity';
import { attributeAuditScope } from '../audit/context';
import { historySurface, importScope, projectImport, requiredImportClasses, signedImportEnrollment, type EffectPrincipal, type ImportOperation } from './delegated-effects';
import { openDoorAtBusinessApproval } from './door.server';

export type Authorize = (classes: ClassAndFacts[], operation?:ImportOperation|'source-read'|'legacy-preflight', held?:HeldImport) => Promise<D1Sql & {approved?:boolean}>;
const deploymentUnavailable=():never=>{throw new DoorError('deployment_authority_unavailable',409);};

async function qualifiedImport(rt:Runtime, state:PolicyState, principal:Principal, key:string, action:DoorAction) {
 const identity=await effectIdentity(rt,state,principal).catch(error=>{
  if (error instanceof ToolRefusal && error.code==='receiver_unqualified') return deploymentUnavailable();
  if (error instanceof ToolRefusal) throw new DoorError(error.code);
  throw error;
 });
 const {adoption,grant}=identity;
 const receiver=grant.receiver, epoch=adoption.binding_epoch, bindings=adoption.bindings;
 const surface=historySurface(action);
 const nativeOwner=identity.authority.receiverOwnerId??identity.nativeOwner;
 if (!epoch || !bindings || key!==identity.installation || !adoption.surfaces.includes(surface) ||
     grant.subject!==identity.authority.owner || !principal.clientId || action==='cancel') return deploymentUnavailable();
 const required=requiredImportClasses(action);
 const legacy=grant.catalogue===CATALOGUE
  ? await signedImportEnrollment(rt.options,state,nativeOwner,surface,required) : null;
 if (!(legacy || (receiver && principal.scopes.length===1 && principal.scopes[0]===importScope))) return deploymentUnavailable();
 const fence=async (classes:ClassAndFacts['class'][])=>{
  const local=legacy ? (classes.length && classes.every(cls=>legacy.classes.includes(cls)) ? legacy.guard : null)
   : await receiverFence(rt.options,identity.business,key,receiver!,principal.scopes,{epoch,bindings},nativeOwner,surface,classes);
  if (!local) return deploymentUnavailable();
  return {sql:`(${identity.authority.guard.sql}) AND (${local.sql})`,
   values:[...identity.authority.guard.values,...local.values]};
 };
 // Apply and Undo need both classes before either can observe the incumbent.
 await fence(required);
 const deployment={id:(legacy??receiver)!.id,epoch};
 return {identity,deployment,surface,fence};
}

/** Only the exact signed Business bearer can enter the delegated import door. */
export async function runDelegatedImport(request: Request, env: ManagedBindings, action: DoorAction, key: string, kid: string,
 work: (owner: {id:string;email:string}, authorize: Authorize, approval: string, effectPrincipal:EffectPrincipal|null, sourceObserved:()=>void) => Promise<Response>): Promise<Response> {
 const trust=agentTrust(env);
 if (!trust || new URL(request.url).origin!==trust.appOrigin) throw new DoorError('grant_binding_mismatch');
 const options=spoolAgentOptions(env), rt:Runtime={options,tools:options.tools,now:Date.now};
 const initial=await policyState(rt), adopted=usesEffects(initial), admission:Admission={...initial};
 const principal=await authenticate({...options,localCredentials:undefined},request,initial.business,admission);
 if (principal?.source!=='business' || !principal.consent || revoked(initial,principal)) throw new DoorError('grant_required',401);
 if (principal.person.role!=='owner' || !principal.scopes.includes(importScope)) throw new DoorError('insufficient_scope');
 const effectMode=principal.grant?.catalogue===CATALOGUE_V2;
 const legacyContinuation=adopted && !effectMode;
 if (legacyContinuation && (principal.grant?.catalogue!==CATALOGUE || !grantMatchesPolicy(initial,principal))) {
  throw new DoorError('grant_required',401);
 }
 const unavailable=policyRefusal(rt,{...initial,document:decisionDocument(initial,principal)},[]);
 if (unavailable) throw new DoorError(unavailable.code);
 const qualified=effectMode || (legacyContinuation && action!=='status' && action!=='reconcile')
  ? await qualifiedImport(rt,initial,principal,key,action) : null;
 const db=env.DB, owner=principal.person;
 if (!adopted) await openDoorAtBusinessApproval(env,key);
 // The owner's switch on Agents. Reading, ending or undoing an earlier import stays open while new ones are off.
 const importRule={key,setting:env.RER_IMPORT_DOOR}, rule=await importSwitch(db,importRule);
 const gate=(['status','reconcile','undo','cancel'] as DoorAction[]).includes(action)?rule.undo:rule.open;
 const permission=await db.prepare(`SELECT (${gate.sql}) AS enabled,
  EXISTS(SELECT 1 FROM ik_door_revoked_keys WHERE installation_id=? AND kid=?) AS revoked`)
  .bind(...gate.params??[],key,kid).first<{enabled:number;revoked:number}>();
 if (permission?.revoked) throw new DoorError('grant_revoked_or_expired');
 if (permission?.enabled!==1) {
  const closed=await importsClosed(db,{...importRule,app:options.name,origin:trust.appOrigin});
  throw closed ? new DoorError(closed.code,403,{message:closed.message,next:closed.next}) : new DoorError('grant_revoked_or_expired');
 }
 const capacity=await admit(rt,principal);
 if (capacity==='revoked') throw new DoorError('grant_revoked_or_expired');
 if (typeof capacity==='number') throw new DoorError('rate_limited',429);

 const effectPrincipal:EffectPrincipal|null=qualified ? {
  business:qualified.identity.business,installation:key,sponsor:qualified.identity.authority.owner,
  actor:principal.agent.id,client:principal.clientId!,consent:principal.consent,scopes:[...principal.scopes].sort(),
  seq:qualified.identity.seq,policyDigest:qualified.identity.adoption.document_sha256,
  deployment:qualified.deployment,...(legacyContinuation ? {predecessor:principal.grant!.policyDigest} : {}),
 } : null;
 const namespace=request.headers.get('X-Import-Source')??'';
 const operationRow=newAudit(rt,principal,'spool.import.'+action,'embedded',null);
 let execution:Evidence|undefined;
 let sourceExecution:{row:ReturnType<typeof newAudit>;evidence:Evidence}|undefined;
 let observed=false;

 /** Under Ask first the owner gets one request for the reviewed import; the agent repeats the same step after the yes. */
 const authorize:Authorize=async (native,operation,held)=>{
  try { return await decide(native,operation,held); }
  catch (error) {
   if (!held || adopted || !(error instanceof DoorError) || error.code!=='approval_required') throw error;
   const {seq,revision}=await policyState(rt);
   // Asked with this call's own Business bearer, so the request can stand on the owner's Today and ends with the Business link.
   const call:Runtime={...rt,tools:registry(options),admission:{seq,businessAuthority:admission.businessAuthority,consent:principal.consent}};
   const {result:answer}=await callTool(call,importApprovalTool,{...held.args,idempotency_key:await importRequestKey(rt,principal,held,revision)},
    principal,'mcp',undefined,call.tools.find(tool=>tool.name===importApprovalTool));
   if (answer.outcome==='pending') throw new DoorError('approval_required',403,{approval:answer.approval!,...answer.business_request?{business_request:answer.business_request}:{}});
   throw answer.outcome==='refused' && answer.code ? new DoorError(answer.code) : error;
  }
 };
 const decide:Authorize=async (native,operation,held)=>{
  const reading=operation==='source-read';
  const preflight=operation==='legacy-preflight';
  const useLegacyDecision=legacyContinuation && !reading;
  const row=reading ? newAudit(rt,principal,'spool.import.source-read','embedded',null) : operationRow;
  const projected=effectPrincipal && !preflight ? await projectImport(effectPrincipal,action,namespace,native,operation) : null;
  const classes=useLegacyDecision ? native : projected?.classes??native;
  if (!await acquireDecision(rt,row.id)) throw new DoorError('decision_busy',409);
  try {
   const state=await policyState(rt);
   const envelope=await db.prepare('SELECT envelope FROM agent_door_state WHERE id=1').first<string>('envelope');
   const control=envelope && JSON.parse(envelope);
   if (!control || state.business!==initial.business || control.seq!==state.seq || control.iat!==state.iat ||
       control.revision!==state.revision || usesEffects(state)!==adopted || (adopted && state.seq!==initial.seq) ||
       revoked(state,principal) || (adopted && !grantMatchesPolicy(state,principal))) {
    throw new DoorError('grant_revoked_or_expired');
   }
   const document=useLegacyDecision ? decisionDocument(state,principal) : state.document;
   const refusal=policyRefusal(rt,{...state,document},classes.map(item=>item.class));
   if (!document || refusal) throw new DoorError(refusal?.code??'policy_unset');
   const revision=useLegacyDecision ? principal.grant!.revision : state.revision;
   const seed=policySeed(rt);
   const decideWith=(counted:Record<string,number>)=>decidePolicy(rt,{document,revision,call:{agent:principal.agent.id,
    specialist:principal.agent.specialist??null,classes},usageToday:usageToday(counted)});
   // One reviewed import is one matter for a daily limit. The yes, or the first step where none is needed, counted it
   // whole, so each later step is decided with the totals of that moment, and counts nothing more.
   const yes=held && !adopted ? await importYes(rt,principal,held,revision) : null;
   let totals=yes?.usage??await usage(rt,document,principal), decision=decideWith(totals);
   const allowed=yes && decision.result==='approval' && await yes.covers(decision.approvers??[]) ? yes : null;
   if (allowed) row.approval={id:allowed.id,by:allowed.by};
   else if (yes) decision=decideWith(totals=await usage(rt,document,principal));
   const begun=held && !adopted && !allowed ? await importCounted(rt,principal,held,revision) : null;
   if (begun) row.idempotency_key=begun.key;
   if (begun?.usage) decision=decideWith(totals=begun.usage);
   if (!allowed && decision.result!=='autonomous' && (decision.result!=='review' || reading || effectMode)) {
    throw new DoorError(decision.result==='approval'?'approval_required':decision.result==='unset'?'policy_unset':'policy_blocked');
   }
   // Reject a legacy policy denial before making a precautionary provider
   // read. Only the final decision returns a write fence and reserves v1 usage.
   if (preflight) return {sql:'0'};
   if (useLegacyDecision && projected) {
    const current=state.document;
    const currentClasses=projected.classes;
    if (!current || currentClasses.some(({class:cls})=>cls!=='own-tool-work' && cls!=='incumbent-read')) {
     throw new DoorError('approval_required',409);
    }
    const currentUsage=await usage(rt,current,principal);
    const currentDecision=decidePolicy(rt,{document:current,revision:state.revision,call:{agent:principal.agent.id,
     specialist:principal.agent.specialist??null,classes:currentClasses},usageToday:usageToday(currentUsage)});
    if (currentDecision.result!=='autonomous') throw new DoorError('policy_blocked',409);
   }
   const sponsor=await authenticate({...options,localCredentials:undefined},request,state.business,{...state});
   const ownerRow=await db.prepare(`SELECT o.version,
    (SELECT owner_id FROM bs_settings WHERE singleton=1 AND stopped=0) AS settings_owner
    FROM oa_operators o WHERE o.id=? AND o.email=? AND o.role='owner' AND o.status='active'`)
    .bind(owner.id,owner.email).first<{version:number;settings_owner:string|null}>();
   if (!ownerRow?.settings_owner || sponsor?.person.id!==owner.id) throw new DoorError('grant_revoked_or_expired');
   const enrollment=qualified && projected ? await qualified.fence(projected.classes.map(item=>item.class)) : null;
   const pairing=enrollment??{sql:'EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=0 AND owner_id=?)',
    values:[ownerRow.settings_owner]};
   const deadline=principal.grant?.expires??control.exp;
   const authority:EffectGuard={sql:`EXISTS(SELECT 1 FROM oa_operators o
    JOIN oa_bootstrap claimed ON claimed.singleton=1 AND claimed.claim_id=o.id
    JOIN agent_door_agents agent ON agent.id=? AND agent.sponsor=o.id AND agent.revoked=0
    JOIN agent_door_state policy ON policy.id=1 AND policy.local_paused=0 AND policy.envelope=?
     AND json_extract(policy.envelope,'$.paused')=0 AND json_extract(policy.envelope,'$.exp')>unixepoch()
    WHERE o.id=? AND o.email=? AND o.role='owner' AND o.status='active' AND o.version=?)
    AND ?>unixepoch()
    AND (${gate.sql})=1
    AND NOT EXISTS(SELECT 1 FROM ik_door_revoked_keys WHERE installation_id=? AND kid=?)
    AND (${pairing.sql})`,
    values:[principal.agent.id,envelope,owner.id,owner.email,ownerRow.version,deadline,...gate.params??[],key,kid,...pairing.values]};
   const evidence={document,usage:totals,classes,result:decision.result,rules:decision.classes,seed,
    ...(projected && qualified ? {effect:{fingerprint:projected.receipt.fingerprint,surface:qualified.surface,
     seq:qualified.identity.seq,policyDigest:qualified.identity.adoption.document_sha256,
     owner:qualified.identity.authority.owner,nativeOwner:qualified.identity.nativeOwner,leaseExpiresAt:state.expires!,
     grant:qualified.identity.grant,continuations:[],nativeClasses:native}} : {})};
   row.decision_id=row.id;
   recordDecision(row,{id:row.id,disposition:decision.result,revision,
    classes:decision.classes.map(item=>({...item,facts:classes.find(cls=>cls.class===item.class)!.facts}))});
   try { await startExecution(rt,row,principal,allowed||begun?.usage?[]:classes,state,evidence,true,undefined,undefined,undefined,authority); }
   catch (error) { if (error instanceof ToolRefusal) throw new DoorError('grant_revoked_or_expired'); throw error; }
   if (reading) sourceExecution={row,evidence};
   else execution=evidence;
   return {approved:!!allowed,sql:allowed?`(${authority.sql}) AND ${held!.guard.sql}`:authority.sql,params:[...authority.values,...allowed?held!.guard.params!:[]]};
  } finally {
   await releaseDecision(rt,row.id);
  }
 };

 const actor=await auditActor(db,{kind:'agent',authority:principal.agent.id,owner:owner.id});
 attributeAuditScope(actor);
 try {
  const response=await work(owner,authorize,canonicalJson([initial.business,owner.id,principal.agent.id]),effectPrincipal,()=>{observed=true});
  if (!execution) return response;
  if (response.ok && execution.result==='review') {
   // One reviewed import runs in many steps. Its plan names the review, so the
   // owner reads each import once and every step points to the same entry.
   const {planId}=await response.clone().json() as {planId?:string};
   const summary={items:[`Import from ${namespace.slice(namespace.indexOf(':')+1)}, ${operationRow.at.slice(0,16).replace('T',' ')} UTC`]};
   operationRow.review={...await openReview(rt,operationRow.tool,principal,operationRow.id,execution,undefined,'embedded',summary,planId && action+'-'+planId),by:null};
  }
  operationRow.outcome=response.ok?'done':'refused';
  if (!response.ok) {
   operationRow.code=((await response.clone().json()) as {error:string}).error;
   await removeUsage(rt,operationRow.id);
  }
  return response;
 } catch (error) {
  operationRow.outcome='failed';
  throw error;
 } finally {
  if (sourceExecution) {
   sourceExecution.row.outcome=observed?'done':'refused';
   await audit(rt,sourceExecution.row,sourceExecution.evidence);
  }
  if (execution) await audit(rt,operationRow,execution);
 }
}
