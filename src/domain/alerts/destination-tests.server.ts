import branding from '../../branding.json';
import { findTarget,resolveTarget } from './targets';
import { AuthError } from '../../modules/operator-auth/index.mjs';
import type { NativeAuthority } from '../agent-door/native-authority';
import { savedSlack } from './slack-destinations.server';
import { sendSlack } from './slack.server';
import { isOncall, oncallAnswer, oncallTest, oncallUnanswered } from './oncall';
import { sendOncall } from './oncall-send.server';
import {auditCommit} from '../audit/context';
import { ownerBatch, type OwnerSession } from '../owner-authority';
import { findDestination, destinationHash, destinationFingerprint, keyBytes } from './destinations.server';
import { sender } from './mail-sender';
import { MailValidationError } from '../../modules/mail/index.mjs';
import { agentMailFrom } from './mail-config';
import { createWebhookProtocol } from '../../modules/integrations/core/webhook';
import { statement as s, type AlertEnvironment } from './types';
/** Refusals that come before a connection is opened. Any other failure of a send leaves open whether it arrived. */
const refusedBefore=/^(egress_(unconfigured|configuration|destination|dns|header|request_invalid|request_too_large)|slack_configuration)/;
const neverLeft=(error:unknown)=>error instanceof MailValidationError||refusedBefore.test((error as Error).message);
const unsent='The TEST was not sent; check the destination before testing again.';
const unanswered='No answer came back, so the TEST may have arrived. Look at the destination before testing again.';
export async function testFingerprint(env:AlertEnvironment,project:string,id:string,channel:string){
 const d=await findDestination(env,project,id,channel);
 return destinationFingerprint(env,d);
}
export async function requireReviewedTest(env:AlertEnvironment,project:string,id:string,channel:string){
 const hash=await testFingerprint(env,project,id,channel);
 if(!await s(env.DB,`SELECT 1 FROM alert_destination_tests WHERE project=? AND destination=? AND fingerprint=? AND state='passing' AND reviewed_at IS NOT NULL`,project,id,hash).first())throw new Error('Test this destination and review its passing result before enabling');
 return s(env.DB,`INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM alert_destination_tests WHERE project=? AND destination=? AND fingerprint=? AND state='passing' AND reviewed_at IS NOT NULL) THEN 1 ELSE 0 END`,project,id,hash);
}
export async function testDestination(env:AlertEnvironment,session:NativeAuthority,project:string,id:string){
 const saved=await s(env.DB,'SELECT 1 FROM alert_destinations WHERE project=? AND id=?',project,id).first();
 const {destinations}=await import('./destinations.server');const channel=saved||await findTarget(env,project,id)?'mail':isOncall(id)||await savedSlack(env,project,id)?'webhook':destinations(env).find(d=>d.id===id&&d.project===project)?.channel;
 if(!channel)throw new Error('Destination not found');
 const destination=await findDestination(env,project,id,channel),fingerprint=await destinationFingerprint(env,destination),time=Date.now(),testId=crypto.randomUUID();
 // Claiming the operational send slot is not a second completed owner change.
 const claim=await ownerBatch(env.DB,session,[s(env.DB,`INSERT INTO alert_destination_tests VALUES(?,?,?,?,'running','TEST started. If no result follows, it may have arrived: look there before testing again.',?,NULL)
 ON CONFLICT(project,destination) DO UPDATE SET fingerprint=excluded.fingerprint,id=excluded.id,state='running',detail=excluded.detail,tested_at=excluded.tested_at,reviewed_at=NULL WHERE alert_destination_tests.tested_at<=? RETURNING id`,project,id,fingerprint,testId,time,time-60000)]);
 if(!claim[0].results.length)throw new Error('Wait one minute before testing this destination again');
 const attribution=session.kind==='agent'?{preparedBy:session.context.actor,approvers:session.context.approvers}:null;
 const label=attribution?` Prepared by ${attribution.preparedBy.label}.${attribution.approvers.length?' Approved by '+attribution.approvers.map(p=>p.name).join(', ')+'.':''}`:'';
 // `left` is true from the moment a message may be out, until an answer says it was refused.
 let state='failing',detail=unsent,left=false;
 try {
  if(channel==='mail'){
   await ownerBatch(env.DB,session,[]);
   const name=await s(env.DB,'SELECT name FROM projects WHERE id=?',project).first<string>('name');
   const mail=sender(env),to=destination.kind==='target'?await resolveTarget(env,project,destination).then(rows=>{if(!rows.length)throw new Error('no_recipients');return rows.map(r=>r.email)}):[destination.recipient!];
   left=true;
   const {status}=await mail.send({deliveryId:testId,from:agentMailFrom(env.MAIL_FROM!,attribution),to,subject:`${branding.name} TEST — destination check`,text:`This is a TEST of your ${branding.name} destination for project ${name}. No issue, alert, assignment or usage counter was changed.${label}`});
   left=['accepted','uncertain'].includes(status);
   state=['accepted','development'].includes(status)?'passing':left?'uncertain':'failing';
   detail=status==='development'?'Local development suppresses mail; this passing local test sent no email.':status==='accepted'?'Provider accepted this TEST. Check the mailbox; acceptance does not confirm recipient receipt.':left?unanswered:status==='rate_limited'?'The mail service takes no more messages for now, so this TEST was not sent.':'The mail service refused this TEST. It was not sent.';
  }else if(destination.kind==='oncall'){
   await ownerBatch(env.DB,session,[]);
   const name=(await s(env.DB,'SELECT name FROM projects WHERE id=?',project).first<{name:string}>())!.name;
   const [opened,closed]=oncallTest(destination,testId,name,time);
   left=true;
   const first=(await sendOncall(destination,JSON.stringify(opened),Date.now)).outcome,taken=first.kind==='accepted';
   // Info severity is Oncall's quiet level, and the test closes itself, so nobody is called out by it.
   const second=taken?(await sendOncall(destination,JSON.stringify(closed),Date.now)).outcome:null;
   left=taken||oncallUnanswered(first.code);
   state=taken?'passing':left?'uncertain':'failing';
   detail=!left?`Oncall did not take the TEST: ${oncallAnswer(first.code)}. Nobody was paged.`
    :!taken?`Oncall did not confirm the TEST: ${oncallAnswer(first.code)}. Look for “TEST from ${branding.name}” there and close it if it is open. It pages nobody.`
    :`Oncall took this TEST for service ${destination.service} at its lowest severity. `+(second?.kind==='accepted'?'It is already closed there and paged nobody.':`It could not be closed there; close “TEST from ${branding.name}” in Oncall.`);
  }else if(destination.kind==='slack'){
   await ownerBatch(env.DB,session,[]);
   left=true;
   const {outcome,messageId}=await sendSlack(env,destination,{test:true,...attribution??{}},Date.now);
   left=['accepted','uncertain'].includes(outcome.kind);
   state=outcome.kind==='accepted'?'passing':left?'uncertain':'failing';
   detail=messageId?`Slack posted TEST · message identifier ${messageId}. Provider acknowledgment; recipient receipt unconfirmed.`
    :left?`Slack did not confirm the TEST (${outcome.code}), so it may have been posted. Look in the channel before testing again.`:`Slack refused the TEST: ${outcome.code}. It was not posted.`;
  }else{
   if(!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');
   const protocol=createWebhookProtocol({resolveDestination:async()=>destination.url!,signingKey:async()=>keyBytes(destination.key)});
   const wire=await protocol.prepare({id:testId,tenant:'spool.'+project,destinationId:id,event:'spool.destination.test',protocol:'webhook',body:JSON.stringify({test:true,message:`This is a ${branding.name} TEST. No issue or alert was created.`,...attribution??{}})},time);
   await ownerBatch(env.DB,session,[]);
   left=true;
   const response=await env.INTEGRATION_EGRESS.send(wire);state=response.status>=200&&response.status<300?'passing':'failing';
   detail=`TEST signature header sent; receiver answered HTTP ${response.status}. Receiver signature verification is not established.`;
  }
 }catch(error){
  // Persist the observed failure; never retry an uncertain effect automatically.
  if(neverLeft(error))left=false;
  state=left?'uncertain':'failing';detail=left?unanswered:unsent;
 }
 await ownerBatch(env.DB,session,[s(env.DB,'UPDATE alert_destination_tests SET state=?,detail=? WHERE project=? AND destination=? AND id=?',state,detail,project,id,testId),auditCommit(env.DB,'changes()>0')]).catch(error=>{
  if(!left)throw error;
  throw Object.assign(new AuthError('The TEST may have arrived, but its result was not saved. Look at the destination before testing again.',503),{uncertain:true});
 });
 return {id:testId,state,message:detail};
}
export async function reviewTest(env:AlertEnvironment,session:NativeAuthority,project:string,id:string,testId:string){
 const reviewedAt=Date.now();
 const result=await ownerBatch(env.DB,session,[s(env.DB,`UPDATE alert_destination_tests SET reviewed_at=? WHERE project=? AND destination=? AND id=? AND state='passing' RETURNING id`,reviewedAt,project,id,testId),auditCommit(env.DB,'changes()>0')]);
 if(!result[0].results.length)throw new Error('A current passing test is required');return {reviewed:true,reviewedAt};
}
