import branding from '../../branding.json';
import type { Room } from '../scheduled/calls';
import { alertServiceWriter } from './service-batch';
import { mailWindow,repeatable } from './mail-retry';
import { sender } from './mail-sender';
import { noticePages } from './capacity-notices';
import { publicOrigin } from './payload';
import { statement as s,type AlertEnvironment } from './types';
import { sendTeamMail,teamMailQueue } from './team-mail';
export type MailQueue={write:(project:string,statement:D1PreparedStatement)=>Promise<D1Result<any>>};
// Reading both queues and naming their projects; then for each mail its recipient, a claim, three calls of the sender and an outcome.
const queueCalls=2,mailCalls=7,page=30;
/** Sends queued digests and notices while `room` has space for one more; the rest wait for the next run. */
export async function scheduledMail(env:AlertEnvironment,time:number,room:Room=()=>true){
 if(!room(queueCalls+mailCalls))return;
 const [own,team]=await env.DB.batch<any>([
  s(env.DB,`SELECT * FROM alert_scheduled_mail WHERE historical=0 AND state IN ('queued','running') ORDER BY kind<>'oncall',updated,created,id LIMIT ${page}`),
  teamMailQueue(env.DB,page),
 ]);
 // Nobody on call was reached: that goes before any digest. The others take turns, a mail that was put back last.
 const rows=[...team.results.map(row=>({row,team:true})),...own.results.map(row=>({row,team:false}))]
  .sort((a,b)=>Number(b.row.kind==='oncall')-Number(a.row.kind==='oncall')||a.row.updated-b.row.updated||a.row.created-b.row.created);
 if(!rows.length)return;
 const writer=await alertServiceWriter(env,rows.flatMap(({row})=>row.project?[row.project]:[]));
 const write:MailQueue['write']=async(project,statement)=>(await writer([{project,statements:[statement]}]))[0][0];
 for(const item of rows){
  if(!room(mailCalls))break;
  // A provider that asks for a pause gets it: what is left goes out with a later run.
  if(!await (item.team?sendTeamMail:sendProjectMail)(env,time,item.row,write))break;
 }
}
async function sendProjectMail(env:AlertEnvironment,time:number,row:any,write:MailQueue['write']){
 // Its text is fixed, so where the provider recognizes a repeat an unclear answer waits for the next minute.
 const repeats=repeatable(env)&&time<row.created+mailWindow;
 if(row.state==='running'){
  if(row.updated+60000<=time)await write(row.project,s(env.DB,"UPDATE alert_scheduled_mail SET state=?,code='claim_expired',updated=? WHERE id=? AND state='running' AND updated+60000<=?",repeats?'queued':'uncertain',time,row.id,time));
  return true;
 }
 let recipient:string|undefined;
 if(row.scope==='personal')recipient=(await s(env.DB,"SELECT email FROM oa_operators WHERE role='owner' AND status='active'").first<any>())?.email;
 else {const settings=await s(env.DB,'SELECT destination FROM alert_digest_settings WHERE project=?',row.project).first<any>();
  if(settings?.destination){const {findDestination}=await import('./destinations.server');try{recipient=(await findDestination(env,row.project,settings.destination,'mail')).recipient}catch{}}
 }
 let mail;try{mail=sender(env);if(!recipient)throw 0}catch{
  await write(row.project,s(env.DB,"UPDATE alert_scheduled_mail SET state='blocked',code='mail_unconfigured',updated=? WHERE id=? AND state='queued'",time,row.id));return true;
 }
 const claim=await write(row.project,s(env.DB,"UPDATE alert_scheduled_mail SET state='running',updated=? WHERE id=? AND state='queued' AND historical=0 RETURNING id",time,row.id));
 if(!claim.results.length)return true;
 let state='uncertain',code='response_unknown';
 const page=noticePages[row.kind],origin=publicOrigin(env.ALERT_PUBLIC_ORIGIN??env.AUTH_ORIGIN);
 try{const result=await mail.send({deliveryId:row.id,from:env.MAIL_FROM!,to:[recipient!],subject:page?row.body.split('\n')[0].slice(0,200):row.kind==='oncall'?(row.period.endsWith('.open')?`${branding.name}: close a page in Oncall by hand`:`${branding.name}: Oncall has not taken a page`):row.kind==='resumption'?`${branding.name} snooze expired — held alerts need attention`:`${branding.name} ${row.kind} ${row.scope} error digest`,text:page&&origin?`${row.body}\n${origin}/projects/${encodeURIComponent(row.project)}/${page}`:row.body});state=result.status==='development'?'accepted':result.status==='rate_limited'?'queued':result.status;code='mail_'+result.status}catch{}
 if(state==='uncertain'&&repeats)state='queued';
 await write(row.project,s(env.DB,"UPDATE alert_scheduled_mail SET state=?,code=?,updated=? WHERE id=? AND state='running' AND updated=?",state,code,time,row.id,time));
 return code!=='mail_rate_limited';
}
