import { createDoorHandler } from '../../modules/import-kit/src/door/handler.ts';
import type { DoorRequest } from '../../modules/import-kit/src/door/types.ts';
import { DoorError, type DoorAction } from '../../modules/import-kit/src/door/protocol.ts';
import { authorized, schemaCurrent, doorFence, erasures, loadSnapshot, planRow } from '../../modules/import-kit/src/door/store.ts';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity.ts';
import type { ManagedBindings } from '../../editor/bindings';
import { agentNamespace, doorDestination, doorKey, importLimits, importSource } from './door.server';
import { runDelegatedImport, type Authorize } from './delegated-policy';
import { removeSentryTarget, sentryTargets } from './targets';
import { withImportTargets } from './catchup-targets';
import { maintainImportShortIds, removeImportIssueShortIds } from './import-short-ids';
import { delegatedRecovery } from './delegated-recovery';
import { classifyPlanEffects } from './plan-policy-effects';
import type { ClassAndFacts } from '../../modules/agent-door/types.ts';
import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';

import { text, uploadRow } from '../../modules/import-kit/src/door/uploads';
import { readAccount } from './retained-sentry';
import { retainedCopy } from './retained-copy';
import { removeHistoricalRule, writeHistoricalRule } from './history-rules';
import { reviewedHistory, together } from './delegated-history';
import { doorRefusal } from './door-refusal';
import { heldImport } from './import-approval';

const prefix='/api/rer/import/';
const actions=new Set<DoorAction>(['uploads','plan','apply','status','reconcile','undo','cancel']);
const pairedTargets:typeof sentryTargets={
 ...sentryTargets,
 remove(destination,kind,id) {
  const deletions=sentryTargets.remove(destination,kind,id);
  return kind==='issue' ? [removeImportIssueShortIds(id),...deletions] : deletions;
 },
};
// Only qualified /2 Apply and its own Undo materialize the disabled rule.
const retainedTargets:typeof sentryTargets={
 ...pairedTargets,
 write(row){return [...pairedTargets.write(row),...writeHistoricalRule(row)];},
 remove(destination,kind,id){
  return kind==='import-proposal'?removeSentryTarget(destination,kind,id,removeHistoricalRule):pairedTargets.remove(destination,kind,id);
 },
};
const noStore={'Cache-Control':'no-store'};

/** Header inspection selects the verifier. No claim read here grants access. */
export function delegatedToken(request: Request): string | null {
 const encoded=request.headers.get('Authorization')?.split('.')[0]?.replace(/^Bearer\s+/i,'');
 if (!encoded || encoded.length>512) return null;
 try {
  const header=JSON.parse(Buffer.from(encoded,'base64url').toString());
  return header.typ==='at+jwt'&&typeof header.kid==='string'?header.kid:null;
 } catch { return null; }
}

async function reviewedApply(admitted:DoorRequest,input:Record<string,unknown>,
 authorize:Authorize,approval:string):Promise<DoorRequest> {
 if (typeof input.planId!=='string' || typeof input.reviewedFingerprint!=='string' || !/^[a-f0-9]{64}$/.test(input.reviewedFingerprint)) {
  throw new DoorError('review_fingerprint_required',400);
 }
 const db=admitted.options.database;
 const row=await planRow(admitted,input.planId);
 if (input.reviewedFingerprint!==row.fingerprint) throw new DoorError('review_fingerprint_mismatch');
 const snapshot=await loadSnapshot(admitted,row);
 const effects=await classifyPlanEffects(db,snapshot);
 const actorApproval='business-agent:'+sha256(canonicalJson([approval,row.id]));
 const prior=await db.prepare('SELECT approval_id,approved_at FROM ik_door_approvals WHERE plan_id=?')
  .bind(row.id).first<{approval_id:string;approved_at:string}>();
 const legacy=prior?.approval_id===actorApproval;
 const approvalRecordId=legacy ? actorApproval : 'business-effects:'+sha256(canonicalJson([actorApproval,effects.binding]));
 const classes=effects.classes;
 if (legacy) {
  // .57 reserved this actor/plan under widening access. Preserve its
  // requirement on resume, alongside any risks found in the saved plan.
  const access=classes.find(item=>item.class==='access');
  if (access && access.facts.direction!=='widens') throw new DoorError('legacy_access_decision_changed',409);
  if (!access) classes.push({class:'access',facts:{measure:1,direction:'widens'}});
 }
 const policy=await authorize(classes,undefined,await heldImport(db,admitted.options.ownerPrincipalId,snapshot,effects.binding));
 // An import under way whose effects changed goes on only under the owner's yes to them as they are now.
 if (prior && prior.approval_id!==approvalRecordId && !(policy.approved && prior.approval_id.startsWith('business-effects:'))) throw new DoorError('approval_mismatch');
 const {installationId,namespace}=admitted.access;
 const immutable={sql:`EXISTS(SELECT 1 FROM ik_door_plans WHERE id=? AND installation_id=? AND namespace=?
  AND complete=1 AND fingerprint=? AND snapshot_hash=?)`,params:[row.id,installationId,namespace,row.fingerprint,row.snapshot_hash]};
 const authority=together(policy,doorFence(installationId,namespace,doorDestination,admitted.epoch),immutable,effects.guard);
 return {...admitted,authority,access:{...admitted.access,fingerprint:input.reviewedFingerprint,
  approvalRecordId:prior?.approval_id??approvalRecordId,approvedAt:prior?.approved_at??new Date().toISOString()}};
}

export async function delegatedImport(request: Request, env: ManagedBindings, kid: string): Promise<Response> {
 const action=new URL(request.url).pathname.slice(prefix.length) as DoorAction;
 if (!actions.has(action)) return Response.json({error:'not_found'},{status:404,headers:noStore});
 if (request.method!=='POST') return Response.json({error:'method_not_allowed'},{status:405,headers:{...noStore,Allow:'POST'}});
 const namespace=request.headers.get('X-Import-Source')??'';
 if (namespace.length>220||!agentNamespace(namespace)) return Response.json({error:'unknown_import_source'},{status:400,headers:noStore});

 const limits=importLimits(namespace);
 try {
  const key=await doorKey(env);
  return await runDelegatedImport(request,env,action,key,kid,async (owner,authorize,approval,effectPrincipal,sourceObserved)=>{
   let prepared:DoorRequest|undefined;
   let sourceReadFence:D1Sql|undefined;
   const response=await createDoorHandler(prefix,env.DB,async (_request,action,database)=>{
    const history=effectPrincipal && (action==='apply'||action==='undo');
    if (effectPrincipal &&
        namespace!=='sentry-org:'+readAccount(env,effectPrincipal).organization) throw new DoorError('unknown_import_source',400);
    if (effectPrincipal && action==='cancel') throw new DoorError('effect_evidence_unavailable',409);
    const predicate = history ? await authorize([{class:'sensitive',facts:{measure:1,counterparty:'internal'}}],'source-read')
     : action==='apply' ? {sql:'0'} : await authorize([{
     class:action==='undo'?'destructive':'standard',facts:{measure:1},
    }]);
    if (history) sourceReadFence=predicate;
    const source=await importSource(env.DB,key,namespace,action,owner.email);
    if (!source) throw new DoorError('unknown_import_source',400);
    const limits=importLimits(namespace), epoch=await erasures(database,doorDestination), fence=doorFence(key,namespace,doorDestination,epoch);
    prepared={via:'grant',epoch,authority:together(predicate,fence),
     options:{database,targets:history?retainedTargets:pairedTargets,ownerPrincipalId:owner.id,destination:doorDestination,limits,format:'json',...source},
     access:{action,installationId:key,email:owner.email,namespace,maxBytes:limits.maxBytes,maxChunks:1024,maxRecords:limits.maxRecords}};
    return prepared;
   },async (request,input)=>{
    const admitted=withImportTargets(request,action,input.planId);
    if (effectPrincipal && action==='plan' && input.goneCursor===undefined) {
     // The native planner can discard credential-bearing or erased input. A
     // preview may only do this with a separately held, byte-equivalent copy.
     const upload=await uploadRow(admitted,text(input.uploadId,'upload_id'));
     const {guard}=await retainedCopy(admitted,upload);
     prepared={...admitted,authority:together(admitted.authority,guard)};
     return prepared;
    }
    if (effectPrincipal && (action==='apply'||action==='undo')) {
     if (!sourceReadFence) throw new DoorError('effect_authority_unavailable',409);
     prepared=await reviewedHistory(admitted,input,env,effectPrincipal,authorize,sourceReadFence,sourceObserved);
     return prepared;
    }
    if (action==='undo'&&typeof input.planId==='string') {
     const fence=await delegatedRecovery(admitted,input.planId);
     prepared={...admitted,authority:together(admitted.authority,fence)};
     return prepared;
    }
    if (action==='apply') {
     prepared=await reviewedApply(admitted,input,authorize,approval);
     return prepared;
    }
    return admitted;
   },schemaCurrent)(request);
   if (!response) throw new DoorError('not_found',404);
   if (!response.ok) return response;
   if (action==='apply' || action==='undo') {
    if (!prepared) throw new DoorError('not_found',404);
    const body=await response.json<{planId:string;job?:{id:string;state:string;fence:number}}>();
    if (body.job) await maintainImportShortIds(prepared,body.job,body.planId);
    return Response.json(body,{status:response.status,headers:response.headers});
   }
   if (action!=='plan') return response;
   const body=await response.json<{planId:string;gone?:string[]}>();
   if(Array.isArray(body.gone))return Response.json(body,{headers:response.headers});
   if (!prepared) throw new DoorError('not_found',404);
   const plan=await loadSnapshot(prepared,await planRow(prepared,body.planId));
   const people=plan.plan.entries.filter(entry=>entry.source.kind==='members').map(entry=>{
    const native=(entry.effects[0]?.value as any)?.native;
    const directory=native?.payload ? JSON.parse(native.payload).directory : undefined;
    return directory?.state ?? 'held';
   });
   const roster={active:people.filter(state=>state==='active').length,held:people.filter(state=>state==='held').length,
    existing:people.filter(state=>state==='existing').length};
   const manifest=plan.plan.entries.find(entry=>entry.source.kind==='manifest')?.source.payload as any;
   await authorized(prepared);
   return Response.json({...body,roster,omissions:manifest?.omissions??[]},{status:response.status,headers:response.headers});
  });
 } catch (error) {
  if (error instanceof DoorError) return Response.json(doorRefusal(error),{status:error.status,headers:noStore});
  throw error;
 }
}
