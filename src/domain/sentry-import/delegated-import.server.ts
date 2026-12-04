import { createDoorHandler } from '../../modules/import-kit/src/door/handler.ts';
import type { DoorRequest } from '../../modules/import-kit/src/door/types.ts';
import { DoorError, type DoorAction } from '../../modules/import-kit/src/door/protocol.ts';
import { authorized, schemaCurrent, doorFence, erasures, loadSnapshot, planRow } from '../../modules/import-kit/src/door/store.ts';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity.ts';
import type { ManagedBindings } from '../../editor/bindings';
import { doorDestination, doorKey, importSource, sentryLimits, sentryNamespace } from './door.server';
import { runDelegatedImport } from './delegated-policy';
import { sentryTargets } from './targets';
import { undoPreflight } from './owner-reads.server';

const prefix='/api/rer/import/';
const actions=new Set<DoorAction>(['uploads','plan','apply','status','reconcile','undo','cancel']);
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

export async function delegatedImport(request: Request, env: ManagedBindings, kid: string): Promise<Response> {
 const action=new URL(request.url).pathname.slice(prefix.length) as DoorAction;
 if (!actions.has(action)) return Response.json({error:'not_found'},{status:404,headers:noStore});
 if (request.method!=='POST') return Response.json({error:'method_not_allowed'},{status:405,headers:{...noStore,Allow:'POST'}});
 const namespace=request.headers.get('X-Import-Source')??'';
 if (namespace.length>220||!sentryNamespace(namespace)) return Response.json({error:'unknown_import_source'},{status:400,headers:noStore});

 try {
  const key=await doorKey(env);
  return await runDelegatedImport(request,env,action,key,kid,async (owner,predicate,approval)=>{
   let prepared:DoorRequest|undefined;
   const response=await createDoorHandler(prefix,env.DB,async (_request,action,database)=>{
    const source=await importSource(env.DB,key,namespace,action,owner.email);
    if (!source) throw new DoorError('unknown_import_source',400);
    const epoch=await erasures(database,doorDestination), fence=doorFence(key,namespace,doorDestination,epoch);
    prepared={via:'grant',epoch,authority:{sql:`(${predicate.sql}) AND (${fence.sql})`,params:[...predicate.params??[],...fence.params??[]]},
     options:{database,targets:sentryTargets,ownerPrincipalId:owner.id,destination:doorDestination,limits:sentryLimits,format:'json',...source},
     access:{action,installationId:key,email:owner.email,namespace,maxBytes:sentryLimits.maxBytes,maxChunks:1024,maxRecords:sentryLimits.maxRecords}};
    return prepared;
   },async (admitted,input)=>{
    if (action==='undo'&&typeof input.planId==='string') {
     const fence=await undoPreflight(admitted,input.planId);
     if (fence) return {...admitted,authority:{sql:`(${admitted.authority.sql}) AND (${fence.sql})`,
      params:[...admitted.authority.params??[],...fence.params??[]]}};
    }
    if (action==='apply') {
     if (typeof input.planId!=='string' || typeof input.reviewedFingerprint!=='string' || !/^[a-f0-9]{64}$/.test(input.reviewedFingerprint)) {
      throw new DoorError('review_fingerprint_required',400);
     }
     const db=admitted.options.database;
     const approvalRecordId='business-agent:'+sha256(canonicalJson([approval,input.planId]));
     const prior=await db.prepare('SELECT approved_at FROM ik_door_approvals WHERE plan_id=? AND approval_id=?')
      .bind(input.planId,approvalRecordId).first<{approved_at:string}>();
     return {...admitted,access:{...admitted.access,fingerprint:input.reviewedFingerprint,
      approvalRecordId,approvedAt:prior?.approved_at??new Date().toISOString()}};
    }
    return admitted;
   },schemaCurrent)(request);
   if (!response) throw new DoorError('not_found',404);
   if (action!=='plan'||!response.ok) return response;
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
  if (error instanceof DoorError) return Response.json({error:error.code},{status:error.status,headers:noStore});
  throw error;
 }
}
