import { rememberCaptureSource } from './capture-sources';
import {prepareScrubbing} from './scrubbing/model';
import { spendKeyEvent, keyLimitedResponse } from './key-rate-limits/model';
import {eventIdentityStatements,type PreparedIdentity} from './identities/intake';
import { auditedBatch } from './audit/context';
import { releasePolicyFence } from './releases/policy';
import { regressionSql,newerReleaseSql } from './releases/order';
import { groupingPolicyFence } from './grouping/policy';
import { inboundPolicyFence } from './filters/policy';
import { matchInbound } from './filters/matcher';
import { inboundMetadata } from './filters/evidence';
import { inboundDomainFences, type DomainDecision } from './filters/domains';
import type { InboundPolicy } from './filters/types';
import { policyMatch, matchArgs } from './suppression/policy-match';
import { normalize, scrub, type Envelope } from './privacy';
import { prepareCapture, reservedCapture, type CapturePlan } from './capture-evidence';
import { minuteBudget, minuteReserve } from './capture-reserve';
import type { AlertEnvironment } from './alerts/types';
import { ingestOrigin } from './origins';
import { admissionAlerts, receivedAtSql } from './alerts/admission';
import { startCaptureHistory, rememberUnsuppressedCapture } from './alerts/capture-history';
import { mintAdmission } from './dev-credentials';
import { credentialDigest, mintedByCurrentPerson } from './credential-fence';
import { assignShortId, ensureShortIds, unnamedSql } from './short-ids/assign';
import { continueKnownError, knownError } from './sentry-import/known-errors';
const observeReleaseSql = `UPDATE issue_resolutions SET observed_seq=(SELECT CASE WHEN ${newerReleaseSql('issue_resolutions.project','incoming','issue_resolutions.observed_seq')} THEN incoming.release_seq ELSE issue_resolutions.observed_seq END FROM events incoming WHERE incoming.project=issue_resolutions.project AND incoming.id=? AND incoming.occurrence=?) WHERE project=? AND issue=?`;
const advanceIssueSql = `UPDATE issues AS i SET count=count+1,last_seen=?,revision=revision+1,state=CASE WHEN state='resolved' AND EXISTS(SELECT 1 FROM events incoming WHERE incoming.project=i.project AND incoming.id=? AND incoming.occurrence=? AND ${regressionSql()} AND NOT EXISTS(SELECT 1 FROM event_suppressions receipt WHERE receipt.project=incoming.project AND receipt.event=incoming.id AND receipt.occurrence=incoming.occurrence)) THEN 'open' ELSE state END WHERE id=?`;

export const stmt=(db:D1Database,sql:string,...args:any[])=>db.prepare(sql).bind(...args);
/** `at` is the time a dry run gives a past event. Live capture leaves it out and reads the clock. */
export interface IngestScope { project:string; keyHash:string; foreign:string|null; revision:number; policy:InboundPolicy; domain:DomainDecision; at?:number }
export function authorizeIngest(c:any,project:string,key:string|undefined){
  return authorizeIngestDigest(c,project,async()=>key?credentialDigest(c.req.raw,key):'');
}
export async function authorizeIngestDigest(c:any,project:string,digest:()=>Promise<string>,recordUse=true):Promise<{scope:IngestScope}|{response:Response}>{
  c.header('Vary','Origin');
  const policy=await ingestOrigin(c.env.DB,project,c.req.header('origin'),c.env.AUTH_ORIGIN,c.req.header('referer'));

  if(policy.allowed&&policy.cors)c.header('Access-Control-Allow-Origin',policy.cors);
  const keyHash=await digest();
  const fence=`hash=? AND project=? AND kind='ingest' AND revoked IS NULL AND ${mintedByCurrentPerson} AND ${await mintAdmission(c.req.raw)}`;
  const grant=keyHash&&(policy.allowed&&recordUse
   ? await stmt(c.env.DB,`UPDATE credentials SET last_used=? WHERE ${fence} RETURNING 1`,Date.now(),keyHash,project).first()
   : await stmt(c.env.DB,`SELECT 1 FROM credentials WHERE ${fence}`,keyHash,project).first());
  if(!grant)return {response:policy.allowed?c.json({outcome:'rejected',reason:'invalid_ingest_key'},401):c.json({outcome:'rejected',reason:policy.domain.reason},403)};
  const scope={project,keyHash,foreign:policy.foreign,revision:policy.revision,policy:policy.policy,domain:policy.domain};
  if(!policy.allowed){
   if(recordUse)await ingestBatch(c,scope,[outcomeStatement(c.env.DB,project,'filtered'),outcomeStatement(c.env.DB,project,'filtered:allowed_domains')]);
   return {response:c.json({outcome:'filtered',reason:policy.domain.reason,filters:['allowed_domains']},403)};
  }
  return {scope};
}
function authority(c:any,scope:IngestScope){
  return stmt(c.env.DB,`INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM credentials WHERE hash=? AND project=? AND kind='ingest' AND revoked IS NULL AND ${mintedByCurrentPerson}) AND (? IS NULL OR EXISTS(SELECT 1 FROM browser_origins WHERE project=? AND origin=?)) THEN 1 ELSE 0 END`,scope.keyHash,scope.project,scope.foreign,scope.project,scope.foreign);
}
export async function ingestBatch(c:any,scope:IngestScope,jobs:D1PreparedStatement[]){
  return auditedBatch(c.env.DB,[authority(c,scope),inboundPolicyFence(c.env.DB,scope.project,scope.revision),...inboundDomainFences(c.env.DB,scope.project,scope.domain),...jobs,authority(c,scope),stmt(c.env.DB,'DELETE FROM spool_authority_guards')]);
}
export function outcomeStatement(db:D1Database,project:string,reason:string,count=1,time=Date.now()){return stmt(db,'INSERT INTO outcomes VALUES(?,?,?,?) ON CONFLICT(project,window,reason) DO UPDATE SET count=count+excluded.count',project,Math.floor(time/60000)*60000,reason,count)}
export async function recordIngest(c:any,scope:IngestScope,reason:string,count=1){await ingestBatch(c,scope,[outcomeStatement(c.env.DB,scope.project,reason,count,scope.at)])}
export async function ingestFailure(c:any,scope:IngestScope,error:unknown){
  const message=String((error as Error).message);
  const policy=await ingestOrigin(c.env.DB,scope.project,c.req.header('origin'),c.env.AUTH_ORIGIN,c.req.header('referer'));
  if(!policy.allowed){c.header('Access-Control-Allow-Origin',undefined);return c.json({outcome:'rejected',reason:policy.domain.reason},403)};
  if(policy.revision!==scope.revision)return c.json({outcome:'rejected',reason:'inbound_policy_changed'},409);
  const grant=await stmt(c.env.DB,`SELECT 1 FROM credentials WHERE hash=? AND project=? AND kind='ingest' AND revoked IS NULL AND ${mintedByCurrentPerson} AND ${await mintAdmission(c.req.raw)}`,scope.keyHash,scope.project).first();
  if(!grant)return c.json({outcome:'rejected',reason:'invalid_ingest_key'},401);
  if(message.includes('key_rate_limited')){await recordIngest(c,scope,'key_rate_limited');return keyLimitedResponse(c,scope)}
  if(message.includes('spool_authority_guards')||message.includes('CHECK constraint failed'))return c.json({outcome:'rejected',reason:'ingest_authority_changed'},403);
  if(message.includes('minute_budget')||message.includes('retained_event_budget')){
    const reason=message.includes('minute_budget')?'minute_budget':'retained_event_budget';c.header('Retry-After','60');
    await recordIngest(c,scope,reason==='minute_budget'?'rate_limited':'budget');return c.json({outcome:'dropped',reason,retryAfter:60},429);
  }
  return c.json({outcome:'unavailable',reason:'transaction_not_confirmed'},503);
}
function sentryTrimming(db:D1Database,project:string,event:Envelope,time?:number){
 const notes=event.sentry?.truncation??[],frames=notes.filter(n=>['middle_frames','invalid_frames'].includes(n.reason)).reduce((sum,n)=>sum+(n.omitted??0),0),values=notes.filter(n=>['value_bytes','value_depth'].includes(n.reason)).length;
 return [...(frames?[outcomeStatement(db,project,'sentry_trimmed_frames',frames,time)]:[]),...(values?[outcomeStatement(db,project,'sentry_trimmed_values',values,time)]:[])];
}
/** The sole native/Sentry admission transaction. Import history never calls this. */
export function dispatchAfterCapture(env: AlertEnvironment, id: string) {
 return import('./alerts/dispatch').then(({dispatchAdmitted})=>dispatchAdmitted(env,id));
}

export function captureFilterMatches(c:any,scope:IngestScope,event:Envelope) {
 return matchInbound(event,scope.policy,inboundMetadata(event,{origin:c.req.header('origin'),referer:c.req.header('referer'),userAgent:c.req.header('user-agent'),clientIp:c.req.header('cf-connecting-ip'),domainAllowed:scope.domain.allowed}));
}

export async function admitEvent(c:any,scope:IngestScope,input:Envelope,digest:string,sentryIntake=false,identity?:PreparedIdentity,preScrubbed?:{
 jobs:D1PreparedStatement[];
 clean?:(text:string)=>string;
 normalized?:boolean;
 planCapture?:(project:string,event:Envelope)=>Promise<CapturePlan>;
 onAlertAdmitted?:(id:string)=>void;
}):Promise<Response>{
  const clean=preScrubbed?.clean??scrub;
  let event=preScrubbed?.normalized?input:normalize(input,clean);const {project}=scope,db=c.env.DB;
  const record=(reason:string)=>recordIngest(c,scope,reason);
  const duplicate=async(row:any)=>{await record(row.digest===digest?'duplicate':'conflict');return c.json({outcome:row.digest===digest?'duplicate':'conflict',issue:row.issue},row.digest===digest?200:409)};
  try{
    const scrubbed=preScrubbed?null:await prepareScrubbing(db,project,event,identity?.scrubbingKey),privacy=preScrubbed??scrubbed!;if(scrubbed)event=normalize(scrubbed.document);
    const matches=captureFilterMatches(c,scope,event);
    if(matches.length){await ingestBatch(c,scope,[outcomeStatement(db,project,'filtered',1,scope.at),...matches.map(id=>outcomeStatement(db,project,'filtered:'+id,1,scope.at))]);return c.json({outcome:'filtered',reason:'inbound_filter',filters:matches},202)}
    const precheck=(await stmt(db,`SELECT e.digest,e.issue,o.total,o.total-o.limited AS spent,
     EXISTS(SELECT 1 FROM projects p ${unnamedSql.joins} WHERE p.id=?1 AND ${unnamedSql.where}) AS unnamed
     FROM (SELECT COALESCE(SUM(count),0) total,COALESCE(SUM(CASE WHEN reason='rate_limited' THEN count END),0) limited FROM outcomes WHERE project=?1 AND window>=?3
      AND reason IN ('accepted','rejected','invalid','oversized','rate_limited','budget','unregistered_release_or_build','missing_release_register_required')) o
     LEFT JOIN events e ON e.project=?1 AND e.id=?2`,project,event.eventId,Math.floor((scope.at??Date.now())/60000)*60000)
     .first<{digest:string|null;issue:string|null;total:number;spent:number;unnamed:number}>())!;
    if(precheck.digest!==null)return await duplicate(precheck);
    if(precheck.total>=minuteBudget&&(precheck.spent>=minuteBudget+minuteReserve||!await reservedCapture(db,project,event,sentryIntake,clean))){await record('rate_limited');c.header('Retry-After','60');return c.json({outcome:'dropped',reason:'minute_budget',retryAfter:60},429)}
    const planned=preScrubbed?.planCapture;
    const prepared=planned ? await planned(project,event).then(plan=>'refusal' in plan?plan:{...plan,jobs:[releasePolicyFence(db,project,plan.policyRevision)]})
      : await prepareCapture(db,project,event,sentryIntake,clean,scope.at);
    if('refusal' in prepared){
     if(prepared.refusal==='retained_event_budget'){await record('budget');c.header('Retry-After','60');return c.json({outcome:'dropped',reason:'retained_event_budget',retryAfter:60},429)}
     await record(prepared.refusal);return c.json({outcome:'rejected',reason:prepared.refusal,register:`/projects/${encodeURIComponent(project)}/releases`},422);
    }
    const {evidence,registeredRelease}=prepared;
    event=evidence.event;
    const releaseSequence=registeredRelease?`(SELECT seq FROM releases WHERE project=? AND name=?)`:'0';
    const releaseArgs=registeredRelease?[project,registeredRelease]:[];
    const {algorithm,basis,fingerprint,route,issue,diagnosis,groupingRevision}=evidence;
    // An error the project's Sentry import already holds continues it, in the state people left it.
    const known=await knownError(db,project,event,issue,diagnosis);
    if(precheck.unnamed)await ensureShortIds(db,project);
    const time=scope.at??Date.now(),originGuard=scope.foreign?crypto.randomUUID():null,alertId=crypto.randomUUID(),occurrence=crypto.randomUUID();
    const {statements:alertStatements,routing}=admissionAlerts(db,{alertId,project,issue,eventId:event.eventId,occurrence,release:event.release,build:event.build,sequence:0,time,origin:c.env.ALERT_PUBLIC_ORIGIN??c.env.AUTH_ORIGIN});
    const jobs=[spendKeyEvent(db,project,scope.keyHash),...privacy.jobs,...prepared.jobs,groupingPolicyFence(db,project,groupingRevision),
      ...(originGuard?[stmt(db,'INSERT INTO browser_origin_guards VALUES(?,?,?)',originGuard,project,scope.foreign)]:[]),
      // The newest message names the issue, also in the alert this event may raise. The identity stays.
      stmt(db,"INSERT INTO issues(id,project,fingerprint,algorithm,title,state,revision,count,first_seen,last_seen,resolved_seq,latest_release_seq) VALUES(?,?,?,?,?,?,0,0,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title WHERE title<>excluded.title",issue,project,fingerprint,algorithm,clean(event.type+': '+event.message),known?.state??'open',time,time,known?.resolved??null,known?.state==='resolved'?Math.max(known.resolved??0,known.latest??0):0),
      ...assignShortId(db,project,issue,time),
      ...(route?[
       stmt(db,'INSERT INTO grouping_routes VALUES(?,?,?,?) ON CONFLICT(project,fingerprint) DO NOTHING',project,route.fingerprint,route.issue,route.basis),
       // Only an event that follows the route depends on it.
       ...route.issue===issue?[stmt(db,'INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM grouping_routes WHERE project=? AND fingerprint=? AND issue=? AND basis=?) THEN 1 ELSE 0 END',project,route.fingerprint,issue,route.basis)]:[],
      ]:[]),
      // Its history began in Sentry, so this installation claims no complete record of it.
      ...known?continueKnownError(db,project,issue,known,time):[startCaptureHistory(db,project,issue,time)],
      stmt(db,`INSERT INTO events(id,project,issue,release,release_seq,build,environment,payload,digest,diagnostic,received,occurrence,historical) VALUES(?,?,?,?,${releaseSequence},?,?,?,?,?,${scope.at??receivedAtSql},?,0)`,event.eventId,project,issue,event.release,...releaseArgs,event.build,event.environment,JSON.stringify(event),digest,diagnosis,occurrence),
      ...identity?eventIdentityStatements(db,identity,event.eventId,occurrence):[],
      stmt(db,`INSERT INTO event_suppressions SELECT e.project,e.id,e.occurrence,(SELECT json_group_array(json_object('id',p.id,'revision',p.revision,'field',p.field,'mode',p.mode,'value',p.value)) FROM suppression_policies p WHERE ${policyMatch}) FROM events e WHERE e.project=? AND e.id=? AND EXISTS(SELECT 1 FROM suppression_policies p WHERE ${policyMatch})`,...matchArgs(project,fingerprint,event.release,event.message),project,event.eventId,...matchArgs(project,fingerprint,event.release,event.message)),
      stmt(db,"INSERT INTO issue_resolutions(project,issue,mode,seen_without_release,updated,boundary_seq,observed_seq) VALUES(?,?,'current',0,?,NULL,0) ON CONFLICT(project,issue) DO NOTHING",project,issue,time),
      stmt(db,observeReleaseSql,event.eventId,occurrence,project,issue),
      ...alertStatements,
      rememberUnsuppressedCapture(db,project,issue,event.eventId,occurrence,time),
      stmt(db,advanceIssueSql,time,event.eventId,occurrence,issue),
      stmt(db,"UPDATE issue_resolutions SET seen_without_release=seen_without_release+1 WHERE project=? AND issue=? AND mode IN ('current','next','named') AND EXISTS(SELECT 1 FROM issues WHERE id=? AND state='resolved') AND ?=''",project,issue,issue,event.release),
      ...prepared.notes!.map(note=>outcomeStatement(db,project,'sentry_release_'+note,1,scope.at)),
      outcomeStatement(db,project,'accepted',1,scope.at),
      ...rememberCaptureSource(db,project,c.req.header('origin'),time),
      ...sentryTrimming(db,project,event,scope.at),
      ...(originGuard?[stmt(db,'DELETE FROM browser_origin_guards WHERE id=?',originGuard)]:[]),
    ];
    let results;
    try{results=await ingestBatch(c,scope,jobs)}catch(error){const retry=await stmt(db,'SELECT digest,issue FROM events WHERE project=? AND id=?',project,event.eventId).first<any>();if(retry)return await duplicate(retry);throw error}
    // The two final statements fence and close the batch. Only a capture that
    // actually routed an intent needs to load the immediate delivery path.
    const routed=results.at(jobs.indexOf(routing)-jobs.length-2);
    if(routed?.meta.changes){
     if(preScrubbed?.onAlertAdmitted)preScrubbed.onAlertAdmitted(alertId);
     else c.executionCtx.waitUntil(dispatchAfterCapture(c.env,alertId));
    }
    return c.json({outcome:'accepted',issue,algorithm,basis:JSON.parse(basis),diagnostic:JSON.parse(diagnosis)},201);
  }catch(error){return ingestFailure(c,scope,error)}
}
