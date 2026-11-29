import { auditLabelFromLookup, auditLabelStatements, subjectBinding } from '../audit/identity';
import { recordAudit } from '../audit/record';
import { operatorMail, productionMailConfig } from '../../auth/mail.server.mjs';
import { localDevelopmentEnabled } from '../../auth/local.server.mjs';
import { parseAddress, validateConfig } from '../../modules/mail/src/core/validation.mjs';
import { meterCalls } from '../scheduled/calls';
import { statement as s } from './types';
import type { AlertEnvironment, MailDeliveryWork, QueuedAlertMail } from './types';
export type MailAttribution={preparedBy:{label:string};approvers:readonly {name:string}[]};
/** Retain the configured sending mailbox while naming the real agent actor. */
export function agentMailFrom(from:string,attribution?:MailAttribution|null) {
 if(!attribution)return from;
 const label=attribution.preparedBy.label.replace(/[\x00-\x1f\x7f<>"\\\u2028\u2029]/g,' ').trim().slice(0,500);
 if(!label)throw new Error('mail_actor_required');
 return `${label} <${parseAddress(from).email}>`;
}
/** The configured provider without audit; callers record each attempt themselves. */
export function mailTransport(env:AlertEnvironment) {
 if(!env.MAIL_PROVIDER||!env.MAIL_FROM)throw new Error('mail_unconfigured');
 if(env.MAIL_PROVIDER==='development') {
  if(env.RER_DEMO !== '1' && !localDevelopmentEnabled(env))throw new Error('mail_unconfigured');
 } else validateConfig(productionMailConfig(env));
 const result=operatorMail(env);if(!result)throw new Error('mail_unconfigured');
 return result;
}
export function sender(env:AlertEnvironment) {
 const result=mailTransport(env);
 return {...result,async send(message:Parameters<typeof result.send>[0]) {
  const aliases=await Promise.all([
   auditLabelStatements(env.DB,{kind:'service',authority:'mail'}),
   auditLabelStatements(env.DB,subjectBinding('delivery',message.deliveryId)),
  ]);
  const [,actor,,subject]=await env.DB.batch(aliases.flat());
  const fact={source:'service' as const,actor:{kind:'service' as const,label:auditLabelFromLookup(actor)},
   subject:{kind:'delivery' as const,label:auditLabelFromLookup(subject)},action:'notification.attempt' as const};
  await recordAudit(env.DB,{...fact,outcome:'started'});
  try{const reply=await result.send(message);await recordAudit(env.DB,{...fact,outcome:mailOutcome(reply.status)});return reply}
  catch(error){await recordAudit(env.DB,{...fact,outcome:'uncertain'});throw error}
 }};
}
export const mailOutcome=(status:string)=>status==='development'?'suppressed' as const:status==='accepted'?'accepted' as const:status==='uncertain'?'uncertain' as const:'failed' as const;
export async function recoverMail(env:AlertEnvironment,time:number) {
 if(!await s(env.DB,"SELECT 1 FROM alert_mail_jobs WHERE state='sending' AND claim_until<=? LIMIT 1",time).first())return;
 await env.DB.batch([
  s(env.DB,`UPDATE alert_mail_attempts SET finished=?,state='uncertain',code='claim_expired' WHERE finished IS NULL AND id IN(SELECT claim FROM alert_mail_jobs WHERE state='sending' AND claim_until<=?)`,time,time),
  s(env.DB,`UPDATE alert_mail_jobs SET state='uncertain',code='claim_expired',claim=NULL,claim_until=NULL WHERE state='sending' AND claim_until<=?`,time),
 ]);
}
// `only` limits a run to the given jobs; claims keep any concurrent run from sending the same job twice.
export async function dispatchMail(env:AlertEnvironment,time:number,only?:string[],attribution?:MailAttribution) {
 const started=Date.now();
 await recoverMail(env,time);
 const jobs=await queuedMail(env.DB,time,only);
 if(!jobs.length)return;
 const {deliverMailJobs}=await import('./mail-delivery');
 await deliverMailJobs(env,jobs,()=>time+Date.now()-started,Infinity,attribution);
 await recoverMail(env,time+Date.now()-started);
}
/** Sends due mail through the private delivery invocation within `allowance` D1 calls; returns the calls used. */
export async function dispatchBoundMail(env:AlertEnvironment,time:number,work:MailDeliveryWork,allowance:number,only?:string[]) {
 const meter=meterCalls(env.DB),started=Date.now();
 if(only)await recoverMail({...env,DB:meter.db},time);
 const jobs=await queuedMail(meter.db,time,only);
 const delivered=jobs.length?await work.deliverMail(jobs,time,started,allowance-meter.used()-(only?2:0)):0;
 if(jobs.length&&only)await recoverMail({...env,DB:meter.db},time+Date.now()-started);
 return meter.used()+delivered;
}
// One delivery run sends at most this many messages, in queue order; the rest wait for the next run.
const mailJobsPerRun=20;
function queuedMail(db:D1Database,time:number,only?:string[]) {
 return s(db,`SELECT j.*,i.rule_id,i.rule_revision,i.destination,i.channel,
  EXISTS(SELECT 1 FROM spool_agent_custody c WHERE c.kind='alert' AND c.id=i.rule_id AND c.project=j.project) AS standing
  FROM alert_mail_jobs j JOIN alert_intents i ON i.id=j.id WHERE i.state<>'snoozed' AND j.state='queued' AND j.next_at<=? AND (? IS NULL OR j.id IN (SELECT value FROM json_each(?))) ORDER BY j.next_at,j.id LIMIT ${mailJobsPerRun}`,time,only?JSON.stringify(only):null,only?JSON.stringify(only):null).all<QueuedAlertMail>().then(result=>result.results);
}
