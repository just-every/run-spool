import type { MailAttribution } from './mail-config';
import { meterCalls } from '../scheduled/calls';
import { repeatable } from './mail-retry';
import { statement as s } from './types';
import type { AlertEnvironment, MailDelivery, MailDeliveryWork, QueuedAlertMail } from './types';
export const mailOutcome=(status:string)=>status==='development'?'suppressed' as const:status==='accepted'?'accepted' as const:status==='uncertain'?'uncertain' as const:'failed' as const;
export async function recoverMail(env:AlertEnvironment,time:number) {
 if(!await s(env.DB,"SELECT 1 FROM alert_mail_jobs WHERE state='sending' AND claim_until<=? LIMIT 1",time).first())return;
 // An interrupted send may have gone out. It waits for its next try where the provider recognizes the repeat.
 const again=repeatable(env)?"attempts<max_attempts AND json_extract(retry_delays,'$['||(attempts-1)||']') IS NOT NULL":'0';
 await env.DB.batch([
  s(env.DB,`UPDATE alert_mail_attempts SET finished=?,state='uncertain',code='claim_expired' WHERE finished IS NULL AND id IN(SELECT claim FROM alert_mail_jobs WHERE state='sending' AND claim_until<=?)`,time,time),
  s(env.DB,`UPDATE alert_mail_jobs SET state=CASE WHEN ${again} THEN 'queued' ELSE 'uncertain' END,
   next_at=CASE WHEN ${again} THEN ?+json_extract(retry_delays,'$['||(attempts-1)||']') ELSE next_at END,
   code='claim_expired',claim=NULL,claim_until=NULL WHERE state='sending' AND claim_until<=?`,time,time),
 ]);
}
// `only` limits a run to the given jobs; claims keep any concurrent run from sending the same job twice.
// Says whether it left a mail that has to go through the agent door, which only happens without `ask`.
export async function dispatchMail(env:AlertEnvironment,time:number,only?:string[],attribution?:MailAttribution,ask=true) {
 const started=Date.now(),clock=()=>time+Date.now()-started;
 await recoverMail(env,time);
 const jobs=await queuedMail(env.DB,time,only);
 if(!jobs.length)return false;
 const [{deliverMailJobs},{sendMailMessages}]=await Promise.all([import('./mail-delivery'),import('./mail-send')]);
 const {asks}=await deliverMailJobs(env,jobs,clock,Infinity,items=>sendMailMessages(env,items,clock),attribution,ask);
 await recoverMail(env,time+Date.now()-started);
 return asks;
}
// One private invocation sends at most this many messages, so its CPU stays within a Workers Free invocation.
const sendsPerInvocation=4;
/** Delivers due mail within `allowance` D1 calls, sending through private invocations. A mail that has to go through the
 * agent door does so beyond that allowance, and only with `ask`. */
export async function dispatchBoundMail(env:AlertEnvironment,time:number,work:MailDeliveryWork,allowance:number,only?:string[],ask=true):Promise<MailDelivery> {
 const meter=meterCalls(env.DB),metered={...env,DB:meter.db},started=Date.now();
 if(only)await recoverMail(metered,time);
 const jobs=await queuedMail(meter.db,time,only);
 if(!jobs.length)return {calls:meter.used(),asks:false};
 const {deliverMailJobs}=await import('./mail-delivery');
 const delivered=await deliverMailJobs(env,jobs,()=>time+Date.now()-started,allowance-meter.used()-(only?2:0),async items=>{
  const sent=[];for(let k=0;k<items.length;k+=sendsPerInvocation)sent.push(...await work.sendMail(items.slice(k,k+sendsPerInvocation),time,started));
  return sent;
 },null,ask);
 if(only)await recoverMail(metered,time+Date.now()-started);
 return {calls:meter.used()+delivered.calls,asks:delivered.asks};
}
// One delivery run claims and records at most this many messages, in queue order, which keeps the minute
// run's CPU within Workers Free's 10 ms (claiming 20 took it to 11 to 21 ms hosted); the rest wait a minute.
export const mailJobsPerRun=6;
/** A person authorized this send in Needs attention, so neither time nor a settled issue stops it. */
export const askedFor=(job:string)=>`EXISTS(SELECT 1 FROM follow_up_attention f WHERE f.project=${job}.project AND f.source='alert' AND f.source_id=${job}.id AND f.state='queued')`;
// Mail of an agent's rule that nobody has said yes to may have to ask, so it has places of its own.
function queuedMail(db:D1Database,time:number,only?:string[]) {
 const list=only?JSON.stringify(only):null;
 return s(db,`WITH due AS MATERIALIZED (SELECT j.id,j.next_at,c.id IS NOT NULL standing,c.id IS NOT NULL AND json_extract(c.principal,'$.yes') IS NULL asks
   FROM alert_mail_jobs j JOIN alert_intents i ON i.id=j.id
   LEFT JOIN spool_agent_custody c ON c.kind='alert' AND c.id=i.rule_id AND c.project=j.project AND json_extract(c.principal,'$.revision')=i.rule_revision
   WHERE i.state<>'snoozed' AND j.state='queued' AND j.next_at<=? AND (? IS NULL OR j.id IN (SELECT value FROM json_each(?)))),
  placed AS (SELECT id,next_at,standing,row_number() OVER (PARTITION BY asks ORDER BY next_at,id) place FROM due)
  SELECT j.*,i.rule_id,i.rule_revision,i.destination,i.channel,
   (SELECT min(started) FROM alert_mail_attempts a WHERE a.delivery_id=j.id) AS first_try,
   EXISTS(SELECT 1 FROM alert_mail_attempts a WHERE a.delivery_id=j.id AND a.state='uncertain') AS unconfirmed,
   ${askedFor('j')} AS asked,placed.standing,max(i.created,coalesce((SELECT released_at FROM alert_suppressed WHERE delivery_id=j.id),0)) AS since
  FROM placed JOIN alert_mail_jobs j ON j.id=placed.id JOIN alert_intents i ON i.id=j.id WHERE placed.place<=${mailJobsPerRun} ORDER BY placed.next_at,placed.id`,time,list,list).all<QueuedAlertMail>().then(result=>result.results);
}
