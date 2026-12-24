import branding from '../../branding.json';
import { teamMailRecipient } from '../members/notifications';
import type { MailQueue } from './scheduled-mail';
import { sender } from './mail-sender';
import { statement as s,type AlertEnvironment } from './types';

/** Queued and claimed team mail, longest waiting first, with the project that names each in the audit. */
export const teamMailQueue=(db:D1Database,limit:number)=>s(db,`SELECT *,(SELECT MIN(t.project) FROM spool_project_teams t WHERE t.organization=m.organization AND t.team=m.team) project
 FROM spool_team_mail m INDEXED BY spool_team_mail_active WHERE historical=0 AND state IN ('queued','running') ORDER BY updated,created,id LIMIT ?`,limit);

/** Sends one queued team mail. Answers false when the provider asked for a pause. */
export async function sendTeamMail(env:AlertEnvironment,time:number,row:any,write:MailQueue['write']) {
 const project:string|null=row.project;
 if(!project){await s(env.DB,"UPDATE spool_team_mail SET state='blocked',code='team_unavailable',updated=? WHERE id=? AND state='queued'",time,row.id).run();return true;}
 if(row.state==='running'){
  if(row.updated+60000<=time)await write(project,s(env.DB,"UPDATE spool_team_mail SET state='uncertain',code='claim_expired',updated=? WHERE id=? AND state='running' AND updated+60000<=?",time,row.id,time));
  return true;
 }
 const recipient=await teamMailRecipient(env.DB,row);
 let mail;try{mail=sender(env);if(!recipient?.scoped)throw new Error('member_unavailable')}catch{
  await write(project,s(env.DB,"UPDATE spool_team_mail SET state='blocked',code=?,updated=? WHERE id=? AND state='queued'",recipient?'mail_unconfigured':'member_unavailable',time,row.id));return true;
 }
 const claim=await write(project,s(env.DB,`UPDATE spool_team_mail SET state='running',updated=? WHERE id=? AND state='queued' AND historical=0
  AND EXISTS(SELECT 1 FROM spool_members m JOIN oa_operators o ON o.id=m.operator_id WHERE m.id=spool_team_mail.member AND m.organization=spool_team_mail.organization AND m.state='active' AND o.status='active') RETURNING id`,time,row.id));
 if(!claim.results.length)return true;
 // Scope is checked again immediately before the provider edge, after claim.
 const current=await teamMailRecipient(env.DB,row);
 if(!current?.scoped){await write(project,s(env.DB,"UPDATE spool_team_mail SET state='blocked',code='member_unavailable',updated=? WHERE id=? AND state='running'",time,row.id));return true;}
 let state='uncertain',code='response_unknown';
 try{const result=await mail.send({deliveryId:row.id,from:env.MAIL_FROM!,to:[current.email],subject:row.kind==='resumption'?`${branding.name} team snooze expired — held alerts need attention`:`${branding.name} ${row.kind} team error digest`,text:row.body});state=result.status==='development'?'accepted':result.status==='rate_limited'?'queued':result.status;code='mail_'+result.status}catch{}
 await write(project,s(env.DB,"UPDATE spool_team_mail SET state=?,code=?,updated=? WHERE id=? AND state='running' AND updated=?",state,code,time,row.id,time));
 return code!=='mail_rate_limited';
}
