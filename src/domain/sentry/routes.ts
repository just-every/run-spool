import {browserError} from '../scrubbing/browser';
import { admitTransactions } from './transactions';
import {stripRelativeQueries} from '../scrub';
import {selectorFields} from '../scrubbing/selectors';
import {prepareScrubbing} from '../scrubbing/model';
import {prepareLocatedLogs} from './located-log';
import {prepareEventIdentity} from '../identities/intake';
import {firstIdentityKeyChanged} from '../identities/key';
import { admitSessions } from '../sessions/intake';
import { filterCategory } from '../filters/categories';
import { Hono, type Context } from 'hono';
import type { Bindings } from '../../auth/bindings';
import { canonical, hash, scrub } from '../privacy';
import { authorizeIngest, admitEvent, recordIngest, ingestBatch, ingestFailure, outcomeStatement, type IngestScope } from '../admission';
import { ingestOrigin } from '../origins';
import { sentryKey } from './auth.ts';
import { convertSentry } from './convert.ts';
import { feedbackInput } from '../feedback/input';
import { admitFeedback } from '../feedback/admission';
import { clientReportCounts } from './client-reports';
import { admitCheckIns } from '../checkins/intake';
import { SentryWireError, readSentryBytes, parseEnvelope, objectJson, unsupportedReason, isErrorEventType, type WireObject } from './wire.ts';
const routes=new Hono<{Bindings:Bindings}>();
async function sentryAuthority(c:Context<{Bindings:Bindings}>,envelope:WireObject={}) {
  const key=sentryKey(c.req.raw,c.req.param('alias')!,envelope);
  const row=await c.env.DB.prepare('SELECT project FROM sentry_project_aliases WHERE id=?').bind(c.req.param('alias')!).first<{project:string}>();
  if(!row)throw new SentryWireError('invalid_ingest_key',401);
  return authorizeIngest(c,row.project,key);
}
type ScrubbingKey=Awaited<ReturnType<typeof prepareScrubbing>>['key'];
export async function prepareException(request:Request,db:D1Database,project:string,raw:WireObject,header:WireObject,key?:ScrubbingKey){
  const privacy=await prepareScrubbing(db,project,raw,key,browserError(request,raw,header));
  const identity=await prepareEventIdentity(db,project,privacy.document.user,privacy);
  const sample=Number(header.trace?.sample_rate),sampleRate=header.trace?.sample_rate!==undefined&&Number.isFinite(sample)&&sample>0&&sample<=1?sample:undefined;
  // Keep the wire document for deduplication. Clean live text before deriving
  // the title, breadcrumb copies and URL tag, without changing stored history.
  const document=privacy.document===raw?structuredClone(raw):privacy.document;
  if(typeof document.request?.url==='string')document.request.url=document.request.url.split(/[?#]/,1)[0];
  for(const selector of ['$message','$exception.value','$breadcrumbs.message']){
    for(const {parent,key} of selectorFields(document,selector)){
      const fields=parent as Record<string,unknown>;
      const text=fields[key];
      if(typeof text==='string')fields[key]=stripRelativeQueries(text);
    }
  }
  const event=convertSentry(document,header.event_id,raw.user!==undefined?'identity_'+identity.reason:undefined,sampleRate);
  return {event,identity,privacy};
}
const paths=['/:alias/envelope/','/:alias/envelope','/:alias/store/','/:alias/store'];
routes.on(['OPTIONS','POST'],paths,async(c,next)=>{
  await next();
  const response=c.res;
  if(response.status<400||!response.headers.get('Content-Type')?.startsWith('application/json'))return;
  const body=await response.json() as {reason?:string;outcome?:string};
  const reason=body.reason??body.outcome??'rejected';
  const headers=new Headers(response.headers);
  headers.set('X-Sentry-Error',reason);
  console.warn(JSON.stringify({source:'spool',event:'sentry_intake_refused',status:response.status,reason}));
  c.res=new Response(JSON.stringify({...body,source:'spool',reason}),{status:response.status,headers});
});
routes.on('OPTIONS',paths,async c=>{
  c.header('Vary','Origin, Access-Control-Request-Method, Access-Control-Request-Headers');
  const alias=c.req.param('alias')!,origin=c.req.header('origin'),requested=c.req.header('access-control-request-headers')??'';
  const headers=requested?requested.toLowerCase().split(',').map(v=>v.trim()):[];
  if(!/^[1-9][0-9]{0,15}$/.test(alias)||!origin||c.req.header('access-control-request-method')!=='POST'||requested.length>256||new Set(headers).size!==headers.length||headers.some(h=>!['content-type','x-sentry-auth','authorization'].includes(h)))return c.json({error:'Preflight not allowed',reason:'preflight_not_allowed'},403);
  const row=await c.env.DB.prepare('SELECT project FROM sentry_project_aliases WHERE id=?').bind(alias).first<{project:string}>();
  if(!row)return c.json({error:'Origin not allowed',reason:'origin_not_allowed'},403);
  const policy=await ingestOrigin(c.env.DB,row.project,origin,c.env.AUTH_ORIGIN,c.req.header('referer'));
  if(!policy.allowed)return c.json({error:'Origin not allowed',reason:policy.domain.reason},403);
  c.header('Access-Control-Allow-Origin',origin);c.header('Access-Control-Allow-Methods','POST');c.header('Access-Control-Allow-Headers','Content-Type, X-Sentry-Auth, Authorization');c.header('Access-Control-Max-Age','60');return c.body(null,204);
});
routes.on('POST',paths,async c=>{
  c.header('Vary','Origin');c.header('Access-Control-Expose-Headers','Retry-After, X-Sentry-Rate-Limits, X-Sentry-Error');
  let scope:IngestScope|undefined;
  try{
    let bytes:Uint8Array;
    try{bytes=await readSentryBytes(c.req.raw)}catch(error){
      // A refused encoding cannot expose envelope credentials. Header/query grants
      // still authorize its outcome through the normal project/origin fences.
      if(error instanceof SentryWireError&&error.status===415){
        const auth=await sentryAuthority(c);if('response' in auth)return auth.response;scope=auth.scope;
      }
      throw error;
    }
    const store=/\/store\/?$/.test(c.req.path);
    // Parse ALL item byte boundaries before authenticating, counting or admitting anything.
    const envelope=store?{header:{},items:[{header:{type:'event'},bytes}]}:parseEnvelope(bytes);
    const auth=await sentryAuthority(c,envelope.header);if('response' in auth)return auth.response;scope=auth.scope;
    type Privacy={jobs:D1PreparedStatement[]};
    let eventScrubbingKey:ScrubbingKey=null;
    const dropped=new Map<string,number>(),clientDiscarded=new Map<string,number>(),events:{event:any;digest:string;identity?:Awaited<ReturnType<typeof prepareEventIdentity>>;privacy?:Privacy;raw?:WireObject}[]=[],feedback=[],checkIns:typeof envelope.items=[],sessions:typeof envelope.items=[],transactions:typeof envelope.items=[];
    let clientReports=0,invalidReports=0,filteredReports=0;
    for(const item of envelope.items){
      if(item.header.type==='client_report'){
        clientReports++;
        try{const counts=clientReportCounts(item.bytes);if((await filterCategory(c,scope)).length){filteredReports++;continue}for(const [reason,count] of counts)clientDiscarded.set(reason,(clientDiscarded.get(reason)??0)+count)}
        catch(error){if(!(error instanceof SentryWireError))throw error;invalidReports++;dropped.set('client_report_invalid',invalidReports)}
        continue;
      }
      if(item.header.type==='feedback'||item.header.type==='user_report'){
        feedback.push(await feedbackInput(objectJson(item.bytes),item.header.type,envelope.header.event_id));continue;
      }
      if(item.header.type==='transaction'){transactions.push(item);continue}
      if(item.header.type==='session'||item.header.type==='sessions'){sessions.push(item);continue}
      if(item.header.type==='check_in'){checkIns.push(item);continue}
      if(item.header.type==='log'){
        const logs=await prepareLocatedLogs(item.bytes,document=>prepareScrubbing(c.env.DB,scope!.project,document));
        if(logs){events.push(...logs.map(log=>({...log,identity:undefined})));continue}
      }
      if(item.header.type!=='event'){const reason=unsupportedReason(item.header.type);dropped.set(reason,(dropped.get(reason)??0)+1);continue}
      let raw:WireObject;
      try{raw=objectJson(item.bytes)}catch(error){
        if(store||!(error instanceof SentryWireError))throw error;
        dropped.set('invalid_item',(dropped.get('invalid_item')??0)+1);continue;
      }
      if(raw.type==='feedback'){feedback.push(await feedbackInput(raw,'feedback',envelope.header.event_id));continue}
      if(raw.type!==undefined&&!isErrorEventType(raw.type)){
        if(store)throw new SentryWireError('unsupported_event_type',422);
        const reason=unsupportedReason(typeof raw.type==='string'?raw.type:'unknown');dropped.set(reason,(dropped.get(reason)??0)+1);continue;
      }
      let prepared:Awaited<ReturnType<typeof prepareException>>;
      try{prepared=await prepareException(c.req.raw,c.env.DB,scope.project,raw,envelope.header,eventScrubbingKey)}catch(error){
        if(store||!(error instanceof SentryWireError))throw error;
        dropped.set('invalid_item',(dropped.get('invalid_item')??0)+1);continue;
      }
      // Events prepared before the first admission must share the same pending
      // project key; each accepted event still commits its own privacy fences.
      eventScrubbingKey=prepared.privacy.key;
      events.push({...prepared,digest:await hash(canonical(raw)),raw});
    }
    if(dropped.size||clientDiscarded.size)await ingestBatch(c,scope,[...dropped,...clientDiscarded].map(([reason,count])=>outcomeStatement(c.env.DB,scope!.project,reason,count)));
    let id:string|undefined,keyRefusal:any,keyLimited=0;
    for(const {event,digest,identity,privacy,raw} of events){
      let response=await admitEvent(c,scope,event,digest,true,identity,privacy);
      // A competing first session or error can install its key before this
      // transaction. Recompute hashes with that key and retry only this item.
      if(response.status===403&&raw&&identity?.identityKey?.pending&&
        (await response.clone().json() as {reason?:string}).reason==='ingest_authority_changed'&&
        await firstIdentityKeyChanged(c.env.DB,scope.project,identity.identityKey)){
        const refreshed=await prepareException(c.req.raw,c.env.DB,scope.project,raw,envelope.header);
        response=await admitEvent(c,scope,refreshed.event,digest,true,refreshed.identity,refreshed.privacy);
      }
      if(!response.ok){const result=await response.json() as any;
        if(response.status===429&&result.reason==='key_rate_limited'){keyRefusal=result;keyLimited++;continue}
        return c.json(result,response.status as any);
      }
      id=event.eventId;
    }
    const transactionCounts=transactions.length?await admitTransactions(c,scope,transactions,envelope.header.event_id):{};
    const receipts=[];
    // Admit errors first so feedback in the same envelope can bind their exact occurrence.
    for(const report of feedback){const response=await admitFeedback(c,scope,report),result=await response.json();if(!response.ok)return c.json(result,response.status as any);receipts.push(result);id??=report.id}
    const {counts:sessionCounts,retryAfter}=sessions.length?await admitSessions(c,scope,sessions,envelope.header.sdk):{counts:{},retryAfter:0};
    const registrationRequired=sessionCounts.missing_release_register_required||sessionCounts.unregistered_release_or_build;
    // A successful mixed envelope can refuse sessions without pausing companion errors.
    if(retryAfter)c.header('X-Sentry-Rate-Limits',`${retryAfter}:session:project:session_rate_limited`);
    const checkInCounts=checkIns.length?await admitCheckIns(c,scope,checkIns):{};
    if(keyLimited)dropped.set('key_rate_limited',keyLimited);
    return c.json({...(keyRefusal??{}),...id?{id}:{},dropped:Object.fromEntries(dropped),...dropped.has('invalid_item')?{refusedItems:[{type:'event',reason:'invalid_item',quantity:dropped.get('invalid_item')}]}:{},...clientReports?{clientReports:{received:clientReports-invalidReports-filteredReports,invalid:invalidReports,...filteredReports?{filtered:filteredReports}:{},discarded:Object.fromEntries(clientDiscarded)}}:{},...receipts.length?{feedback:receipts}:{},...checkIns.length?{checkIns:checkInCounts}:{},...sessions.length?{sessions:sessionCounts}:{},...transactions.length?{transactions:transactionCounts}:{},...registrationRequired?{register:`/projects/${encodeURIComponent(scope.project)}/releases`}:{}},keyLimited?429:200);
  }catch(error){
    if(error instanceof SentryWireError){
      if(scope){try{await recordIngest(c,scope,error.status===415?'unsupported_content_encoding':error.reason.includes('feedback')?error.status===413?'feedback_oversized':'feedback_invalid':error.reason==='missing_release_register_required'?error.reason:error.status===413?'oversized':'invalid')}catch(failure){return ingestFailure(c,scope,failure)}}
      return c.json({outcome:'rejected',reason:error.reason,...error.encoding?{encoding:scrub(error.encoding)}:{},...error.reason==='missing_release_register_required'&&scope?{register:`/projects/${encodeURIComponent(scope.project)}/releases`}:{}},error.status as any);
    }
    if(scope){if(String((error as Error).message).startsWith('D1'))return ingestFailure(c,scope,error);await recordIngest(c,scope,'invalid')}
    return c.json({outcome:'rejected',reason:'invalid_payload'},400);
  }
});
export default routes;
