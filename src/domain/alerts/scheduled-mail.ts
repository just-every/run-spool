import branding from '../../branding.json';
import { alertServiceBatch } from './service-batch';
import { mailWindow,repeatable } from './mail-retry';
import { sender } from './mail-sender';
import { noticePages } from './capacity-notices';
import { publicOrigin } from './payload';
import { statement as s,type AlertEnvironment } from './types';
import { scheduledTeamMail } from './team-mail';
/** What one mail takes: its recipient, and a claim and an outcome that each name their project and actor. */
export const scheduledMailCalls=12;
/** `fits` says whether the run has room for one more mail; those left wait for the next run. */
export async function scheduledMail(env:AlertEnvironment,time:number,fits=()=>true){
 await scheduledTeamMail(env,time);
 const rows=(await s(env.DB,"SELECT * FROM alert_scheduled_mail WHERE historical=0 AND state IN ('queued','running') ORDER BY created,id LIMIT 30").all<any>()).results;
 // Its text is fixed, so where the provider recognizes a repeat an unclear answer waits for the next minute.
 const repeats=(row:any)=>repeatable(env)&&time<row.created+mailWindow;
 for(const row of rows){
  if(!fits())break;
  if(row.state==='running'){
   if(row.updated+60000<=time)await alertServiceBatch(env,row.project,[s(env.DB,"UPDATE alert_scheduled_mail SET state=?,code='claim_expired',updated=? WHERE id=? AND state='running' AND updated+60000<=?",repeats(row)?'queued':'uncertain',time,row.id,time)]);
   continue;
  }
  let recipient:string|undefined;
  if(row.scope==='personal')recipient=(await s(env.DB,"SELECT email FROM oa_operators WHERE role='owner' AND status='active'").first<any>())?.email;
  else {const settings=await s(env.DB,'SELECT destination FROM alert_digest_settings WHERE project=?',row.project).first<any>();
   if(settings?.destination){const {findDestination}=await import('./destinations.server');try{recipient=(await findDestination(env,row.project,settings.destination,'mail')).recipient}catch{}}
  }
  let mail;try{mail=sender(env);if(!recipient)throw 0}catch{
   await alertServiceBatch(env,row.project,[s(env.DB,"UPDATE alert_scheduled_mail SET state='blocked',code='mail_unconfigured',updated=? WHERE id=? AND state='queued'",time,row.id)]);continue;
  }
  const claim=await alertServiceBatch(env,row.project,[s(env.DB,"UPDATE alert_scheduled_mail SET state='running',updated=? WHERE id=? AND state='queued' AND historical=0 RETURNING id",time,row.id)]);
  if(!claim[0].results.length)continue;
  let state='uncertain',code='response_unknown';
  const page=noticePages[row.kind],origin=publicOrigin(env.ALERT_PUBLIC_ORIGIN??env.AUTH_ORIGIN);
  try{const result=await mail.send({deliveryId:row.id,from:env.MAIL_FROM!,to:[recipient!],subject:page?row.body.split('\n')[0].slice(0,200):row.kind==='oncall'?(row.period.endsWith('.open')?`${branding.name}: close a page in Oncall by hand`:`${branding.name}: Oncall has not taken a page`):row.kind==='resumption'?`${branding.name} snooze expired — held alerts need attention`:`${branding.name} ${row.kind} ${row.scope} error digest`,text:page&&origin?`${row.body}\n${origin}/projects/${encodeURIComponent(row.project)}/${page}`:row.body});state=result.status==='development'?'accepted':result.status==='rate_limited'?'queued':result.status;code='mail_'+result.status}catch{}
  if(state==='uncertain'&&repeats(row))state='queued';
  await alertServiceBatch(env,row.project,[s(env.DB,"UPDATE alert_scheduled_mail SET state=?,code=?,updated=? WHERE id=? AND state='running' AND updated=?",state,code,time,row.id,time)]);
 }
}
