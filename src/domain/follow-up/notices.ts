import branding from '../../branding.json' with { type: 'json' };
import { dispatchStanding } from '../agent-door/standing';
import type { Bindings } from '../../auth/bindings';
import { createWebhookProtocol } from '../../modules/integrations/core/webhook';
import { validateDestination } from '../../modules/integrations/core/destination';
import { validateMessage } from '../../modules/mail/src/core/validation.mjs';
import { scrub } from '../privacy';
import { findDestination, destinationHash, destinationFingerprint, keyBytes } from '../alerts/destinations.server';
import { requireReviewedTest } from '../alerts/destination-tests.server';
import { sendSlack } from '../alerts/slack.server';
import { sender } from '../alerts/mail-sender';
import { agentMailFrom, type MailAttribution } from '../alerts/mail-config';
import { auditSubject, serviceActor } from '../audit/identity';
import { recordAudit } from '../audit/record';
import { text } from '../agent-projection';
import { mailPauses, mailTries, mailWindow, repeatable } from '../alerts/mail-retry';
import { activeOwnerEmail, ownerMailbox } from '../alerts/owner-mailbox';
import { issueLink, publicOrigin } from '../alerts/payload';
import { undeliveredReason } from '../alerts/undelivered';
import { channelRoute, currentRoute, ownerRoute } from './route';
import { s, type Environment } from './types';
import { activeProjectRecipient } from '../members/notifications';
import { whenChanged } from '../work-gates';
/** What waits, in words for whoever is the backup. The reason itself stays at the end of the mail. */
const waiting=(reason:string)=>reason==='send_overdue'?'An alert mail or message has not been sent for more than five minutes.':
 reason.startsWith('unacknowledged')?'An error alert has been open for a day and nobody has taken it up.':
 reason.startsWith('capture_loss')?'Some data did not reach Spool, so an error may be missing.':
 ['unexpected_response','provider_uncertain','mail_response_unknown','claim_expired'].includes(reason)?'An alert may not have arrived: the mail or chat service gave no clear answer. Spool does not send it again by itself.':
 'Something Spool should have finished is waiting for a person.';
type NoticeResult={state:string;code:string;messageId?:string;retryAfterMs?:number};
type PreparedNotice={digest:string;recipient?:string;provider?:'slack';send:(claim:string,now:()=>number)=>Promise<NoticeResult>};

export async function queueNotices(env:Environment,time:number) {
 // A notice is keyed by the original attention item and destination, never by
 // another notice. Changing the alternate cannot recurse through its failures.
 // Both reads cover every open item, so they run when attention or its routing changed.
 const body=`json_object('schema','spool.follow_up.v1','attentionId',a.id,'source',a.source,'reason',a.reason,'due',a.due,
   'delivery',json(CASE WHEN h.state IN ('pending','queued','sending','retrying','uncertain','blocked','rejected') THEN json_object('channel',h.channel,'state',h.state,'code',h.code) END))`;
 const insert=(destination:string,channel:string)=>`INSERT INTO follow_up_notices(id,attention,project,destination,channel,next_at,body)
  SELECT lower(hex(randomblob(16))),a.id,a.project,${destination},${channel},?1,${body}`;
 const delivery="LEFT JOIN alert_history h ON a.source='alert' AND h.id=a.source_id AND h.project=a.project";
 await whenChanged(env.DB,'follow_up_notices',time,[
  s(env.DB,`${insert('c.destination','c.channel')}
  FROM follow_up_attention a JOIN follow_up_settings c ON c.project=a.project ${delivery}
  WHERE c.destination IS NOT NULL AND NOT EXISTS(SELECT 1 FROM spool_follow_up_alternates m WHERE m.project=a.project)
   AND a.historical=0 AND a.state NOT IN ('completed','canceled') AND a.source_id NOT LIKE 'team-mail:%' AND a.source_id NOT LIKE 'alternate:%'
  ON CONFLICT(attention,destination,channel) DO NOTHING`,time),
  s(env.DB,`${insert("'member:'||m.member","'mail'")}
  FROM follow_up_attention a JOIN spool_follow_up_alternates m ON m.project=a.project ${delivery}
  WHERE a.historical=0 AND a.state NOT IN ('completed','canceled') AND a.source_id NOT LIKE 'team-mail:%' AND a.source_id NOT LIKE 'alternate:%'
  ON CONFLICT(attention,destination,channel) DO NOTHING`,time),
  // Until a project names an alternate, a failed alert goes to the installation owner and to another channel of the project.
  s(env.DB,`${insert(`'${ownerMailbox}'`,"'mail'")} ${ownerRoute} ON CONFLICT(attention,destination,channel) DO NOTHING`,time),
  s(env.DB,`${insert('r.destination',"'webhook'")} ${channelRoute} ON CONFLICT(attention,destination,channel) DO NOTHING`,time),
 ]);
}

const ownerEmail=async(db:D1Database)=>(await db.prepare(`SELECT ${activeOwnerEmail} email`).first<{email:string|null}>())?.email??undefined;
/** The person a mail notice is for, if its destination is a person rather than a configured address. */
const person=async(db:D1Database,row:any)=>row.destination.startsWith('member:')?(await activeProjectRecipient(db,row.project,row.destination.slice(7)))?.email:ownerEmail(db);
const toPerson=(row:any)=>row.channel==='mail'&&(row.destination===ownerMailbox||row.destination.startsWith('member:'));

/** The stored notice with the alert it is about. The alert's title is read when sending, so a withdrawn one never leaves. */
async function noticeBody(env:Environment,row:any) {
 const {delivery,...body}=JSON.parse(row.body);
 const alert=delivery&&await s(env.DB,`SELECT l.issue,l.created,json_extract(l.payload,'$.title') title,p.name FROM follow_up_attention a JOIN projects p ON p.id=a.project
  JOIN alert_history h ON h.id=a.source_id AND h.project=a.project JOIN alerts l ON l.id=h.alert_id WHERE a.id=?`,row.attention).first<{issue:string|null;created:number;title:string|null;name:string}>();
 return alert?{...body,alert:{project:scrub(alert.name),title:text(alert.title,300).replace(/[\x00-\x1f\x7f]/g,' ')||'Alert',since:new Date(alert.created).toISOString(),...undeliveredReason({...delivery,issue:alert.issue}),
  issueId:alert.issue,url:alert.issue&&issueLink(publicOrigin(env.ALERT_PUBLIC_ORIGIN??env.AUTH_ORIGIN),row.project,alert.issue)}}:body;
}

async function prepare(env:Environment,row:any,time:number,attribution?:MailAttribution):Promise<PreparedNotice> {
 const destination:any=toPerson(row)?{recipient:await person(env.DB,row)}:await findDestination(env,row.project,row.destination,row.channel);
 if(toPerson(row)&&!destination.recipient)throw new Error('member_unavailable');
 const body=await noticeBody(env,row);
 if(row.channel==='mail') {
  const mail=sender(env),{alert}=body,origin=publicOrigin(env.AUTH_ORIGIN),base=origin&&`${origin}/projects/${encodeURIComponent(row.project)}`,owner=row.destination===ownerMailbox;
  // An alert that arrived is not under Needs attention: its open error is under Issues.
  const [place,page]=body.reason==='unacknowledged'&&!alert?['Issues','issues']:['Needs attention','alerts'];
  const message={deliveryId:'follow-up-'+row.id,from:agentMailFrom(env.MAIL_FROM!,attribution),to:[destination.recipient!],subject:alert?`${alert.project}: an alert may not have reached anybody`:`${branding.name} needs attention`,
   text:`${alert?`${branding.name} raised an alert that may not have reached anybody.\n\nAlert: ${alert.title}\nProject: ${alert.project}\nSince: ${alert.since}\nWhy: ${alert.why}\nWhat to do: ${alert.next}${alert.url?`\n${alert.url}`:''}`:waiting(body.reason)}${base?`\n\nSee what is waiting, under ${place}:\n${base}/${page}`:''}\n\n${owner?'You get this mail because you own this installation and the project names no backup for work that waits too long.':"You get this mail because this address is the project's backup for work that waits too long."}\nItem ${body.attentionId} (${body.reason}), due ${new Date(body.due).toISOString()}`};
  validateMessage(message,env.MAIL_PROVIDER);
  return {recipient:destination.recipient,digest:await destinationHash(env,JSON.stringify([destination.recipient,env.MAIL_FROM,env.MAIL_PROVIDER])),send:async()=>{
   const result=await mail.send(message);
   return result.status==='development'?{state:'completed',code:'suppressed_locally'}:
    result.status==='accepted'?{state:'completed',code:'mail_accepted'}:
    result.status==='rate_limited'?{state:'queued',code:'mail_rate_limited'}:
    result.status==='rejected'?{state:'failed',code:'mail_rejected'}:{state:'uncertain',code:'mail_response_unknown'};
  }};
 }
 if(!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');
 if(destination.kind==='slack'){
  await requireReviewedTest(env,row.project,row.destination,row.channel);
  const digest=await destinationFingerprint(env,destination);
  return {digest,provider:'slack',send:async(claim,now)=>{
   const fact={source:'service' as const,actor:await serviceActor(env.DB,'slack'),action:'notification.attempt' as const,subject:await auditSubject(env.DB,'delivery',row.id,row.project)};
   await recordAudit(env.DB,{...fact,outcome:'started'});
   // The credential, reviewed test, claim and alternate must still be current
   // after the audit awaits, immediately before crossing the provider boundary.
   const authority=await s(env.DB,`SELECT n.claim_until FROM follow_up_notices n
    JOIN slack_destinations d ON d.project=n.project AND d.id=n.destination
    JOIN alert_destination_tests t ON t.project=d.project AND t.destination=d.id
    JOIN follow_up_attention a ON a.id=n.attention AND a.historical=0 AND a.state NOT IN ('completed','canceled')
    WHERE n.id=? AND n.claim=? AND n.state='running' AND n.claim_until>?
     AND d.channel_id=? AND d.bot_token=? AND t.fingerprint=? AND t.state='passing' AND t.reviewed_at IS NOT NULL
     AND ${currentRoute('n')}`,row.id,claim,now(),destination.channelId,destination.token,digest).first<{claim_until:number}>();
   if(!authority||authority.claim_until<=now()){
    await recordAudit(env.DB,{...fact,outcome:'denied'});
    return {state:'blocked',code:'destination_changed'};
   }
   try{
    const result=await sendSlack(env,destination,body,now),outcome=result.outcome;
    await recordAudit(env.DB,{...fact,outcome:outcome.kind==='accepted'?'accepted':outcome.kind==='uncertain'?'uncertain':'failed'});
    return {state:outcome.kind==='accepted'?'completed':outcome.kind==='retryable'?'queued':outcome.kind==='rejected'?'failed':'uncertain',code:outcome.code,messageId:result.messageId,retryAfterMs:outcome.kind==='retryable'?outcome.retryAfterMs:undefined};
   }catch(error){
    await recordAudit(env.DB,{...fact,outcome:'uncertain'});
    return {state:'uncertain',code:(error as Error).message==='slack_timeout'?'slack_timeout':'slack_transport_failed'};
   }
  }};
 }
 const protocol=createWebhookProtocol({resolveDestination:async()=>destination.url!,signingKey:async()=>keyBytes(destination.key)});
 const wire=await protocol.prepare({id:'follow-up-'+row.id,tenant:'spool.'+row.project,destinationId:row.destination,event:'spool.automation.attention',protocol:'webhook',body:JSON.stringify(body)},time);
 validateDestination(wire.url);
 return {digest:await destinationHash(env,wire.url),send:async()=>{
  const fact={source:'service' as const,actor:await serviceActor(env.DB,'webhook'),action:'notification.attempt' as const,subject:await auditSubject(env.DB,'delivery',row.id,row.project)};
  await recordAudit(env.DB,{...fact,outcome:'started'});
  try{
   const response=await env.INTEGRATION_EGRESS!.send(wire),outcome=protocol.classify(response,Date.now());
   await recordAudit(env.DB,{...fact,outcome:outcome.kind==='accepted'?'accepted':outcome.kind==='uncertain'?'uncertain':'failed'});
   return {state:outcome.kind==='accepted'?'completed':outcome.kind==='retryable'?'queued':outcome.kind==='rejected'?'failed':'uncertain',code:outcome.code,retryAfterMs:outcome.kind==='retryable'?outcome.retryAfterMs:undefined};
  }catch(error){await recordAudit(env.DB,{...fact,outcome:'uncertain'});throw error;}
 }};
}

/** `fits` says whether the run has room for one more notice, `door` whether it has room for one through the agent door;
 * those left wait for a later run. */
export async function dispatchNotices(env:Environment,time:number,only?:string[],attribution?:MailAttribution,fits=()=>true,door=()=>true) {
 // Mail through a provider that recognizes a repeat is tried again, like the alerts themselves.
 const repeats=repeatable(env),again=repeats?`channel='mail' AND attempts<${mailTries}`:'0';
 const [interrupted,due]=await env.DB.batch<any>([
  s(env.DB,"SELECT 1 FROM follow_up_notices WHERE state='running' AND claim_until<=? LIMIT 1",time),
  s(env.DB,`SELECT n.*,(SELECT min(started) FROM follow_up_attempts t WHERE t.notice=n.id) first_try FROM follow_up_notices n
   WHERE n.state='queued' AND n.next_at<=? AND ${currentRoute('n')} AND (? IS NULL OR n.id IN (SELECT value FROM json_each(?))) ORDER BY n.next_at,n.id LIMIT 30`,time,only?JSON.stringify(only):null,only?JSON.stringify(only):null),
 ]);
 // An interrupted notice waits for its next try, so it is never among those due now.
 if(interrupted.results.length)await env.DB.batch([
  s(env.DB,"UPDATE follow_up_attempts SET state='uncertain',code='claim_expired',finished=? WHERE finished IS NULL AND id IN(SELECT claim FROM follow_up_notices WHERE state='running' AND claim_until<=?)",time,time),
  s(env.DB,`UPDATE follow_up_notices SET state=CASE WHEN ${again} THEN 'queued' ELSE 'uncertain' END,next_at=CASE WHEN ${again} THEN ?+json_extract('${JSON.stringify(mailPauses)}','$['||(attempts-1)||']') ELSE next_at END,
   code='claim_expired',claim=NULL,claim_until=NULL WHERE state='running' AND claim_until<=?`,time,time),
 ]);
 for(const row of due.results) {
  if(!fits())break;
  const repeated=row.channel==='mail'&&repeats,lastTry=(row.first_try??time)+mailWindow;
  if(repeated&&time>lastTry){await s(env.DB,"UPDATE follow_up_notices SET state='uncertain' WHERE id=? AND state='queued'",row.id).run();continue;}
  const standing=await dispatchStanding(env as Bindings&Environment,'followup',row.id,()=>time,undefined,door);
  if(standing.owned)continue;
  let prepared;
  try {
   prepared=await prepare(env,row,time,attribution??standing.attribution);
   if(row.destination_hash!==null&&row.destination_hash!==prepared.digest)throw new Error('destination_changed');
  }catch{
   await s(env.DB,"UPDATE follow_up_notices SET state='blocked',code='preflight_failed' WHERE id=? AND state='queued'",row.id).run();continue;
  }
  const claim=crypto.randomUUID(),clockStart=Date.now(),now=()=>time+Date.now()-clockStart;
  // An overlapping tick may already have attempted and deferred this snapshot
  // (Retry-After or backoff). Claim only the selected attempt while still due.
  const result=await env.DB.batch([
   s(env.DB,`UPDATE follow_up_notices SET state='running',claim=?,claim_until=?,attempts=attempts+1,destination_hash=COALESCE(destination_hash,?) WHERE id=? AND state='queued' AND next_at<=? AND attempts=? AND attempts<${repeated?mailTries:4}
    AND ${currentRoute('follow_up_notices')}
    AND EXISTS(SELECT 1 FROM follow_up_attention a WHERE a.id=attention AND a.historical=0 AND a.state NOT IN ('completed','canceled')) RETURNING id`,claim,now()+60000,prepared.digest,row.id,time,row.attempts),
   s(env.DB,'INSERT INTO follow_up_attempts(id,notice,project,number,started) SELECT claim,id,project,attempts,? FROM follow_up_notices WHERE id=? AND claim=?',now(),row.id,claim),
   ...prepared.provider?[s(env.DB,'INSERT INTO follow_up_notice_meta(notice,project,provider,message_id) SELECT id,project,?,NULL FROM follow_up_notices WHERE id=? AND claim=? ON CONFLICT(notice) DO NOTHING',prepared.provider,row.id,claim)]:[],
  ]);
  if(!result[0].results.length)continue;
  // Claim and current alternate are checked once more after preparation yields.
  const authority=await s(env.DB,`SELECT n.claim_until FROM follow_up_notices n WHERE n.id=? AND n.claim=? AND n.state='running' AND n.claim_until>?
   AND ${currentRoute('n')}`,row.id,claim,now()).first<{claim_until:number}>();
  let state='blocked',code='alternate_changed',messageId:string|undefined,retryAfterMs:number|undefined;
  if(authority&&authority.claim_until>now()&&(!toPerson(row)||await person(env.DB,row)===prepared.recipient)){
   state='uncertain';code='response_unknown';
   try{const result=await prepared.send(claim,now);state=result.state;code=result.code;messageId=result.messageId;retryAfterMs=result.retryAfterMs;}catch{/* A started effect cannot establish rejection. */}
  }
  const finished=now(),attempt=state;
  let retryDelay:number;
  if(repeated) {
   retryDelay=mailPauses[row.attempts]??0;
   const more=row.attempts+1<mailTries&&finished+retryDelay<=lastTry;
   if(state==='uncertain'&&more)state='queued';
   else if(state==='queued'&&!more)state='failed';
  } else {
   if(state==='queued'&&row.attempts+1>=4)state='failed';
   const backoff=1000*Math.pow(5,row.attempts);
   retryDelay=Number.isFinite(retryAfterMs)?Math.max(backoff,retryAfterMs!):backoff;
  }
  await env.DB.batch([
   s(env.DB,`UPDATE follow_up_attempts SET finished=?,state=?,code=? WHERE id=? AND finished IS NULL AND EXISTS(SELECT 1 FROM follow_up_notices WHERE id=? AND claim=? AND state='running' AND claim_until>?)`,finished,attempt==='queued'?state:attempt,code,claim,row.id,claim,finished),
   ...messageId?[s(env.DB,"UPDATE follow_up_notice_meta SET message_id=? WHERE notice=? AND project=? AND EXISTS(SELECT 1 FROM follow_up_notices n WHERE n.id=notice AND n.claim=? AND n.state='running' AND n.claim_until>?)",messageId,row.id,row.project,claim,finished)]:[],
   s(env.DB,"UPDATE follow_up_notices SET state=?,code=?,next_at=?,claim=NULL,claim_until=NULL WHERE id=? AND claim=? AND state='running' AND claim_until>?",state,code,finished+retryDelay,row.id,claim,finished),
  ]);
 }
}
