import branding from '../../branding.json';
import { primaryShortIdSql } from '../short-ids/lookup';
import { auditSubject, serviceActor } from '../audit/identity';
import { recordAudit } from '../audit/record';
import { routeStatements } from './admission';
import { scrubDigest } from './digest-text';
import { oncallAnswer, oncallIssueUrl, oncallPage, oncallSettle, type OncallEvent } from './oncall';
import { savedOncall, type OncallDestination } from './oncall-destinations.server';
import { attempted, closing, hitPeople, overSql, peopleCandidates, untoldSql, watchedSql } from './oncall-watch';
import { sendOncall } from './oncall-send.server';
import { heldBack } from '../agent-door/held-words';
import { alertServiceBatch } from './service-batch';
import { statement as s, type AlertEnvironment, type Intent } from './types';

// While Oncall does not take a page it is offered again after 1, 1, 2 and 5 minutes, then every 10 minutes for a day
// and every hour until a week has passed. Closing the error ends it at once.
const minutes=[1,1,2,5,...Array(144).fill(10),...Array(144).fill(60)];
const offers=JSON.stringify(minutes.map(value=>value*60000)),week=7*86400000;

/** The exact event Oncall is offered, or null when the error was closed before its page went out. */
export async function pageBody(env:AlertEnvironment,intent:Intent,destination:OncallDestination) {
 const body=JSON.parse(intent.body),issue=body.key??body.issueId,time=Date.now();
 const facts=(await s(env.DB,`SELECT p.name,i.state,COALESCE(${closing('p.id','?2')},'first') episode,
   (${hitPeople('p.id','?2',`MAX(?3-86400000,COALESCE(${closing('p.id','?2','created')},0))`,'?3+1')}) people
  FROM projects p LEFT JOIN issues i ON i.project=p.id AND i.id=?2 WHERE p.id=?1`,intent.project,issue,time).first<{name:string;state:string|null;episode:string;people:number}>())!;
 if(facts.state==='resolved'||facts.state==='suppressed')return null;
 // An earlier expansion of this page keeps its exact content: Oncall knows it by that.
 if(body.eventId===intent.id)return body.generation===facts.episode?intent.body:null;
 return JSON.stringify(oncallPage(destination,intent.id,body,{episode:facts.episode,people:facts.people,projectName:facts.name}));
}
/** Marks a queued page as watched (`expanded=2`): offered while it matters, then settled when its error closes. */
export const watchPage=(db:D1Database,intent:Intent)=>[
 s(db,"UPDATE integration_deliveries SET max_attempts=?,retry_delays=? WHERE namespace='spool.'||? AND id=? AND attempts=0",minutes.length+1,offers,intent.project,intent.id),
 s(db,"UPDATE alert_intents SET expanded=2,state='queued',code=NULL WHERE id=? AND state IN ('pending','blocked')",intent.id),
];

/** Routes rules that wait for a number of people, once an error has reached them. */
export async function routePeople(env:AlertEnvironment,time:number,more:()=>boolean) {
 const rows=(await s(env.DB,peopleCandidates,time).all<{rule:string;alert:string}>()).results;let routed=false;
 for(const row of rows){if(!more())break;await env.DB.batch(routeStatements(env.DB,row.alert,time,row.rule));routed=true;}
 return routed;
}

/** Before anything is sent: pages of closed errors are withdrawn, and an offer that ended without an answer is made again. */
export async function withdrawPages(env:AlertEnvironment,time:number) {
 const rows=(await s(env.DB,`SELECT i.id,i.project,${overSql} over FROM ${watchedSql} JOIN integration_deliveries d ON d.namespace='spool.'||i.project AND d.id=i.id
  WHERE d.state='uncertain' OR d.state IN ('queued','rejected') AND ${overSql} LIMIT 100`).all<{id:string;project:string;over:number}>()).results;
 if(!rows.length)return false;
 const over=JSON.stringify(rows.filter(row=>row.over).map(row=>row.id)),again=JSON.stringify(rows.filter(row=>!row.over).map(row=>row.id));
 const waiting=(alias:string)=>`EXISTS(SELECT 1 FROM integration_deliveries d WHERE d.namespace='spool.'||${alias}.project AND d.id=${alias}.id AND d.state IN ('queued','rejected','uncertain'))`;
 await env.DB.batch([
  // Oncall may hold a page it never confirmed, so one that was offered at all is still settled there.
  s(env.DB,`UPDATE alert_intents AS i SET state='cancelled',code='issue_closed',expanded=CASE WHEN ${attempted} THEN 2 ELSE 1 END WHERE id IN (SELECT value FROM json_each(?)) AND ${waiting('i')}`,over),
  s(env.DB,`DELETE FROM integration_deliveries WHERE state IN ('queued','rejected','uncertain') AND (namespace,id) IN (SELECT 'spool.'||project,id FROM alert_intents WHERE id IN (SELECT value FROM json_each(?)) AND code='issue_closed')`,over),
  s(env.DB,"UPDATE integration_deliveries SET state='queued',next_at=? WHERE state='uncertain' AND (namespace,id) IN (SELECT 'spool.'||project,id FROM alert_intents WHERE id IN (SELECT value FROM json_each(?)))",time,again),
 ]);
 return true;
}

type Watched={id:string;project:string;destination:string;body:string;name:string;short_id:string|null};
const watchedFacts=`i.id,i.project,i.destination,i.body,p.name,(SELECT ${primaryShortIdSql('issue')} FROM issues issue WHERE issue.project=i.project AND issue.id=json_extract(i.body,'$.key')) short_id`;
const ownerMail=(env:AlertEnvironment,row:Watched,period:string,lines:string[],time:number)=>
 s(env.DB,`INSERT INTO alert_scheduled_mail(id,project,kind,scope,period,body,created,updated) VALUES(?,?,'oncall','personal',?,?,?,?) ON CONFLICT(project,kind,scope,period) DO NOTHING`,
  'oncall-'+crypto.randomUUID(),row.project,period,scrubDigest(lines.join('\n')),time,time);

/** Settles one closed error in Oncall. A failed offer repeats every minute for an hour and then every ten; its fixed
 * event identity makes a repeat harmless, so it needs no claim. */
export async function settlePage(env:AlertEnvironment,time:number) {
 const row=await s(env.DB,`SELECT * FROM (SELECT ${watchedFacts},i.rowid turn,${closing('i.project',"json_extract(i.body,'$.key')",'created')} closed
   FROM ${watchedSql} JOIN projects p ON p.id=i.project LEFT JOIN integration_deliveries d ON d.namespace='spool.'||i.project AND d.id=i.id WHERE ${overSql} AND (d.state IS NULL OR d.state='accepted'))
  WHERE closed>=?1-3600000 OR (turn+?1/60000)%10=0 ORDER BY (turn+?1/60000)%10,closed LIMIT 1`,time).first<Watched&{closed:number}>();
 if(!row)return;
 const destination=await savedOncall(env,row.project,row.destination);if(!destination)return;
 const page=JSON.parse(row.body) as OncallEvent;
 const fact={source:'service' as const,actor:await serviceActor(env.DB,'webhook'),action:'notification.attempt' as const,subject:await auditSubject(env.DB,'delivery',row.id)};
 await recordAudit(env.DB,{...fact,outcome:'started'});
 const {outcome}=await sendOncall(destination,JSON.stringify(oncallSettle(page,page.eventId+'.settled',row.name,row.short_id,row.closed)),()=>time);
 await recordAudit(env.DB,{...fact,outcome:outcome.kind==='accepted'?'accepted':'failed'});
 const ended=outcome.kind!=='accepted'&&(outcome.kind==='rejected'||row.closed<time-week);
 if(outcome.kind!=='accepted'&&!ended)return;
 if(ended)await alertServiceBatch(env,row.project,[ownerMail(env,row,`${page.key}.${page.generation}.open`,[
  `${row.short_id??'An error'} in ${row.name} is closed in ${branding.name}, but Oncall may still show its page as open: ${oncallAnswer(outcome.code)}.`,'',`Close it there by hand. ${branding.name} has stopped trying.`],time)]);
 await s(env.DB,`UPDATE alert_intents SET expanded=1 WHERE project=? AND expanded=2 AND destination=? AND json_extract(body,'$.key')=? AND json_extract(body,'$.generation')=?`,row.project,row.destination,page.key,page.generation).run();
}

type Untold=Watched&{label:string;state:string;held:string|null;answer:string|null};
/** What the owner reads about a page that Oncall has not taken, or that was held back before it was offered. */
function untoldLines(env:AlertEnvironment,row:Untold,page:OncallEvent) {
 const held=heldBack(row.held),name=branding.name;
 return [held?`${name} has not sent a page, so nobody on call may know about this error.`:`Oncall has not taken a page from ${name}, so nobody on call may know about this error.`,'',page.title,
  `Project: ${row.name}`,...row.short_id?[`Short ID: ${row.short_id}`]:[],oncallIssueUrl(env.AUTH_ORIGIN,row.project,page.key)??'','',`Oncall destination: ${row.label}`,
  ...held?[`What happened: ${held.why}`,held.waiting?'Open Agents to decide how this rule sends.':`${name} will not send this page.`]
   :[`What happened: ${oncallAnswer(row.answer)}.`,row.state==='rejected'?`${name} will not offer this page again. Check the destination in Alerts, then test it.`:`${name} keeps offering it until Oncall takes it or the error is closed.`]];
}
/** Tells the owner by mail, once for each time an error opens, that nobody has been paged for it yet. One project a run. */
export async function tellOwner(env:AlertEnvironment,time:number) {
 const rows=(await s(env.DB,`SELECT ${watchedFacts},o.label,d.state,i.code held,(SELECT json_extract(t.outcome,'$.code') FROM integration_attempts t WHERE t.namespace=d.namespace AND t.delivery_id=d.id ORDER BY t.number DESC LIMIT 1) answer
  FROM ${watchedSql} JOIN projects p ON p.id=i.project JOIN integration_deliveries d ON d.namespace='spool.'||i.project AND d.id=i.id WHERE ${untoldSql('?1')} ORDER BY i.created LIMIT 10`,time).all<Untold>()).results;
 const told=new Map<string,D1PreparedStatement>();
 for(const row of rows.filter(row=>row.project===rows[0].project)){
  const page=JSON.parse(row.body) as OncallEvent,period=`${page.key}.${page.generation}`;
  if(!told.has(period))told.set(period,ownerMail(env,row,period,untoldLines(env,row,page),time));
 }
 if(told.size)await alertServiceBatch(env,rows[0].project,[...told.values()]);
}
