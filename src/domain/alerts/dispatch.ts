import { destinations, findDestination } from './destinations.server';
import { holdAlerts, expireSnoozes, releaseQuietHours } from './snoozes';
import type { webhookService } from './webhook.server';
import { dispatchBoundMail, dispatchMail, recoverMail } from './mail';
import { blockIntent, blockReason, expandMailIntents } from './mail-expansion';
import { alertCalls, keepTurn, meterCalls, type AgentWork, type RunShare } from '../scheduled/calls';
import { synchronizeHistory } from './history';
import { alertBody } from '../stored-text';
import type { ScheduledDue } from '../scheduled/due';
import { namespace, statement as s } from './types';
import type { AlertEnvironment, ImmediateAlertWork, Intent, MailExpansionIntent, MailIntent, PendingAlertIntent, ProjectExpansion, ScheduledAlertWork } from './types';
// Webhook delivery loads its service, the agent door and Slack only when a project has webhook work.
type WebhookService=ReturnType<typeof webhookService>;
const webhookServiceFor=(env:AlertEnvironment,project:string,now:()=>number,door?:()=>boolean)=>{let service:Promise<WebhookService>|undefined;return ()=>service??=import('./webhook.server').then(m=>m.webhookService(env,project,now,door));};
const oncallPages=()=>import('./oncall-pages.server');
const webhookEnvelope=(intent:Intent)=>({id:intent.id,tenant:namespace(intent.project),destinationId:intent.destination,event:intent.event,protocol:'webhook',body:intent.body});
// Expansion is idempotent: mail jobs and webhook deliveries are keyed by the intent id, and every send first takes a
// durable claim, so the scheduled run and the dispatch after ingest can both reach the same intent without a second send.
async function expandWebhook(env:AlertEnvironment,service:()=>Promise<WebhookService>,intent:Intent) {
 try {
  if(!await s(env.DB,"SELECT 1 FROM alert_intents WHERE id=? AND state IN ('pending','blocked')",intent.id).first())return null;
  // An intent routed before a scrubber change is delivered with today's scrub.
  const body=alertBody(intent.body)!;
  if(body!==intent.body){await s(env.DB,'UPDATE alert_intents SET body=? WHERE id=? AND body=?',body,intent.id,intent.body).run();intent.body=body;}
  const destination=await findDestination(env,intent.project,intent.destination,'webhook');
  if(destination.kind==='oncall'){
   const {pageBody,watchPage}=await oncallPages(),page=await pageBody(env,intent,destination);
   if(!page){await s(env.DB,"UPDATE alert_intents SET state='cancelled',code='issue_closed' WHERE id=? AND expanded=0 AND state IN ('pending','blocked')",intent.id).run();return 'cancelled';}
   if(page!==intent.body){await s(env.DB,"UPDATE alert_intents SET body=? WHERE id=? AND expanded=0 AND state IN ('pending','blocked') AND body=?",page,intent.id,intent.body).run();intent.body=page;}
   await (await service()).enqueue(webhookEnvelope(intent));
   await env.DB.batch(watchPage(env.DB,intent));
   return 'queued';
  }
  if(destination.kind==='slack')await s(env.DB,'INSERT INTO slack_delivery_meta(project,delivery_id,message_id) VALUES(?,?,NULL) ON CONFLICT(delivery_id) DO NOTHING',intent.project,intent.id).run();
  await (await service()).enqueue(webhookEnvelope(intent));
  await s(env.DB,`UPDATE alert_intents SET expanded=1,state='queued',code=NULL WHERE id=? AND state IN ('pending','blocked')`,intent.id).run();
  return 'queued';
 } catch(error) {
  return (await blockIntent(env.DB,intent.id,blockReason(error)).run()).meta.changes?'blocked':null;
 }
}

function environmentMailDestinations(env:AlertEnvironment) {
 try{return destinations(env).filter(row=>row.channel==='mail');}catch{return [];}
}

// A project's visit reads this many pending intents; the minute run's private invocations carry them.
const pendingPage=12;
async function pendingExpansion(db:D1Database,project:string) {
 // Seek on either side of the cursor. Sorting the selected IDs keeps work bounded by the page size.
 return (await s(db,`WITH cursor(last) AS MATERIALIZED (
   SELECT COALESCE((SELECT last_intent FROM alert_expansion_cursors WHERE project=?1),'')
  ), after AS MATERIALIZED (
   SELECT id FROM alert_intents INDEXED BY alert_intents_unexpanded
   WHERE project=?1 AND expanded=0 AND state IN ('pending','blocked') AND id>(SELECT last FROM cursor) ORDER BY id LIMIT ${pendingPage}
  ), around AS (
   SELECT id FROM alert_intents INDEXED BY alert_intents_unexpanded
   WHERE project=?1 AND expanded=0 AND state IN ('pending','blocked') AND id<=(SELECT last FROM cursor) ORDER BY id LIMIT (${pendingPage}-(SELECT COUNT(*) FROM after))
  ), selected AS (
   SELECT 0 segment,id FROM after UNION ALL SELECT 1,id FROM around
  ) SELECT i.*, CASE WHEN i.channel='mail' AND i.state='blocked' AND i.code='configuration_or_authority' THEN
   NOT EXISTS(SELECT 1 FROM alert_target_destinations t WHERE t.project=i.project AND t.id=i.destination)
   AND NOT EXISTS(SELECT 1 FROM alert_destinations d WHERE d.project=i.project AND d.id=i.destination)
  ELSE 0 END AS unresolved_mail
  FROM selected JOIN alert_intents i ON i.id=selected.id ORDER BY selected.segment,i.id`,project).all<PendingAlertIntent>()).results;
}

function currentBody(intent:Intent) {
 try{return alertBody(intent.body)===intent.body;}catch{return true;}
}
/** Sends the new-issue and regression alerts one admitted event routed now, instead of at the next scheduled run.
 * What has to go through the agent door gets the next run to itself: the event has used most of this request's calls. */
export async function dispatchAdmitted(env:AlertEnvironment,alertId:string,work?:ImmediateAlertWork) {
 const now=()=>Date.now();
 const intents=(await s(env.DB,`SELECT * FROM alert_intents WHERE alert_id=? AND event IN ('spool.issue.new','spool.issue.regressed') AND expanded=0 AND state='pending' ORDER BY id`,alertId).all<Intent>()).results;
 if(!intents.length)return;
 await holdAlerts(env,now());
 if(work&&intents.every((intent):intent is MailIntent=>intent.channel==='mail')) {
  await work.expandAdmittedMail(intents);
  // The capture, its audit and planning calls, and expansion also count
  // toward the D1 calls of this HTTP request.
  if((await dispatchBoundMail(env,now(),work,admittedMailCalls,intents.map(intent=>intent.id),false)).asks)await keepTurn(env.DB,'agentMail',now()).run();
  await synchronizeHistory(env,now());
  return;
 }
 const later=new Set<AgentWork>(),service=webhookServiceFor(env,intents[0].project,now,()=>{later.add('agentWebhook');return false;});
 const mailIntents=intents.filter(row=>row.channel==='mail');
 if(mailIntents.length)await expandMailIntents(env,mailIntents,now());
 for(const intent of intents.filter(row=>row.channel==='webhook'))await expandWebhook(env,service,intent);
 for(const intent of intents.filter(row=>row.channel==='webhook'))await (await service()).dispatch(intent.id);
 if(mailIntents.length&&await dispatchMail(env,now(),mailIntents.map(row=>row.id),undefined,false))later.add('agentMail');
 if(later.size)await env.DB.batch([...later].map(work=>keepTurn(env.DB,work,now())));
 await synchronizeHistory(env,now());
}
// An admitted event's request has already used its capture and audit calls.
const admittedMailCalls=12;

export async function expandAdmittedMail(env:AlertEnvironment,intents:MailIntent[]) {
 await expandMailIntents(env,intents,Date.now());
}

const advanceProject=(db:D1Database,project:string)=>s(db,"INSERT INTO alert_scheduler(id,last_project) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_project=excluded.last_project",project);
const expansionCursor=(db:D1Database,project:string,last:string)=>s(db,'INSERT INTO alert_expansion_cursors(project,last_intent) VALUES(?,?) ON CONFLICT(project) DO UPDATE SET last_intent=excluded.last_intent',project,last);

// Missing destinations are checked at selection on every visit. A newly configured
// destination or an older body needing scrubbing still takes the full live path.
function unchangedIntents(env:AlertEnvironment,project:string,intents:PendingAlertIntent[]) {
 let configured:ReturnType<typeof environmentMailDestinations>|undefined;
 return intents.map(intent=>!!intent.unresolved_mail&&!(configured??=environmentMailDestinations(env)).some(d=>d.project===project&&d.id===intent.destination)&&currentBody(intent));
}

// One expansion takes at most this many intents, which keeps its private invocation within Workers Free's
// 10 ms of CPU (a hosted 20-intent expansion took 7 to 13 ms); later intents wait for the next minute.
const mailIntentsPerRun=6;
/** Expands a project's mail intents in queue order with one batch that also moves its cursor. */
export async function expandProjectMail(env:AlertEnvironment,project:string,intents:PendingAlertIntent[],time:number,allowance:number,advance:boolean):Promise<ProjectExpansion> {
 const unchanged=unchangedIntents(env,project,intents),expandable=intents.filter((_,k)=>!unchanged[k]);
 // The cursor moves past every intent before the first one this run could not take.
 const cursor=(taken:number)=>{
  const end=taken<expandable.length?intents.indexOf(expandable[taken]):intents.length;
  if(!end)return [];
  return [expansionCursor(env.DB,project,intents[end-1].id),...(end===intents.length&&advance?[advanceProject(env.DB,project)]:[])];
 };
 const {outcomes,calls,taken}=await expandMailIntents(env,expandable.slice(0,mailIntentsPerRun),time,allowance,cursor);
 const results=[...outcomes.values()];
 return {changed:results.some(Boolean),mail:results.includes('queued'),webhook:false,complete:taken===expandable.length,calls};
}

// Calls one intent of a project with webhook destinations can take: the webhook
// enqueue reads its destination, rule and signing intent before writing.
const mixedIntentCalls=10;
async function expandProjectAlerts(env:AlertEnvironment,project:string,intents:PendingAlertIntent[],now:()=>number,service:()=>Promise<WebhookService>,fits:Fits):Promise<ProjectExpansion> {
 const unchanged=unchangedIntents(env,project,intents);
 let last:string|undefined,changed=false,mail=false,webhook=false;
 try {
  for(const [k,intent] of intents.entries()) {
   if(!unchanged[k]){
    if(!fits('intent',mixedIntentCalls))break;
    const result=intent.channel==='mail'?(await expandMailIntents(env,[intent],now())).outcomes.get(intent.id)??null:await expandWebhook(env,service,intent);
    if(result)changed=true;
    if(result==='queued'&&intent.channel==='mail')mail=true;
    if(result==='queued'&&intent.channel==='webhook')webhook=true;
   }
   last=intent.id;
  }
 } finally {
  if(last!==undefined)await expansionCursor(env.DB,project,last).run();
 }
 return {changed,mail,webhook,complete:last===intents.at(-1)?.id,calls:0};
}

// D1 calls held back for the run's mail delivery and history; one project's expansion; one webhook attempt.
const deliveryCalls=6,projectCalls=3,webhookCalls=20,settleCalls=13,ownerCalls=3;
// Evaluating the metric rules, and what follows for every run: people, the hold, the project list, withdrawn pages and one project's mail.
const metricCalls=3,sendingCalls=17;
export type Fits=(unit:string,calls:number)=>boolean;
/** `share` is this run's room, and `spent` hears of the D1 calls that private invocations made: what one may use while
 * it runs, then the difference to what it used. So the run's count holds even when an invocation fails. */
export async function runAlerts(env:AlertEnvironment,scheduledTime:number,due:ScheduledDue,work:ScheduledAlertWork,share:RunShare,spent:(calls:number)=>void) {
 const started=Date.now(),now=()=>Math.max(Date.now(),scheduledTime+Date.now()-started);
 // Every stage below counts its D1 calls here; private invocations report theirs back.
 const meter=meterCalls(env.DB),metered={...env,DB:meter.db};
 let remote=0;
 const charge=(calls:number)=>{remote+=calls;spent(calls);};
 const privately=async<T>(allowance:number,run:(allowance:number)=>Promise<T>,used:(result:T)=>number)=>{
  charge(allowance);const result=await run(allowance);charge(used(result)-allowance);return result;
 };
 const left=()=>alertCalls-meter.used()-remote,first=new Set<string>();
 const room=share.room('webhooks'),webhookRoom=share.for('webhooks'),oncallRoom=share.for('oncall');
 // A stage takes its next unit while that unit and the delivery reserve still fit. The first unit of each kind
 // needs only room in the whole run, so a backlog moves even when one unit alone is larger than the alerts' part.
 const fits:Fits=(unit,calls)=>{
  if(first.has(unit)&&left()<calls+deliveryCalls||!(unit==='webhook'?webhookRoom:room)(calls+deliveryCalls))return false;
  first.add(unit);return true;
 };
 // Upkeep steps aside when the run is full: evaluating rules, holding what is snoozed and sending come first.
 const upkeep=(calls:number)=>share.last(calls+(due.spikes?spikeCalls:0)+(due.metrics?metricCalls:0)+sendingCalls);
 if(due.recoverMail)await recoverMail(metered,now());
 if(due.snoozes&&upkeep(3))await expireSnoozes(metered,scheduledTime);
 if(due.providerEvents&&upkeep(3))await (await import('./provider-events.server')).projectProviderEvents(metered,100);
 const importing=due.importedRules&&upkeep(2+metricCalls);
 if(importing)await (await import('./import-waiting')).activateImportedAlerts(metered.DB,scheduledTime);
 let spikesChanged=false;
 if(due.spikes)spikesChanged=(await privately(Math.max(spikeCalls,left()-deliveryCalls-projectCalls-1),allowance=>work.spikes(scheduledTime,due.last_spike_rule,allowance),spikes=>spikes.calls)).changed;
 if(due.transactions&&upkeep(1))await s(metered.DB,'DELETE FROM sentry_transactions WHERE received<?',Math.floor(scheduledTime/60000)*60000-30*86400000).run();
 // A newly activated metric has no state and is evaluated in this minute.
 const metricsChanged=(due.metrics||importing)&&await (await import('./metrics')).evaluateMetrics(metered,scheduledTime);
 const peopleRouted=due.people&&await (await oncallPages()).routePeople(metered,now(),()=>fits('people',1));
 const newAlerts=spikesChanged||metricsChanged||peopleRouted;
 // What this releases is sent by the next minute's run.
 const released=due.releaseQuiet&&upkeep(3)&&await releaseQuietHours(metered,scheduledTime);
 if(due.hold||newAlerts&&due.holdsConfigured)await holdAlerts(metered,scheduledTime);
 const dispatch=due.expand||due.webhooks||newAlerts;
 const projects=dispatch?(await s(metered.DB,`SELECT project FROM (SELECT DISTINCT project FROM alert_intents INDEXED BY alert_intents_unexpanded WHERE expanded=0 AND state IN ('pending','blocked') UNION SELECT DISTINCT project FROM alert_mail_jobs INDEXED BY alert_mail_jobs_active WHERE state IN ('queued','sending') UNION SELECT DISTINCT substr(namespace,7) project FROM integration_deliveries WHERE state IN ('queued','sending')) ORDER BY CASE WHEN project>? THEN 0 ELSE 1 END,project LIMIT 20`,due.last_project).all<{project:string}>()).results:[];
 let expandedMail=false,deliveryChanged=!!due.oncall&&await (await oncallPages()).withdrawPages(metered,now()),webhooksSent=0;
 // A project left unvisited keeps its place: the scheduler's project cursor moves only past finished projects.
 for(const {project} of projects) {
  if(!fits('project',projectCalls))break;
  const service=webhookServiceFor(metered,project,now,()=>share.agent('agentWebhook'));
  if(due.webhooks&&(await (await service()).recoverExpired()).length)deliveryChanged=true;
  const intents=await pendingExpansion(metered.DB,project);
  const mailOnly=intents.length>0&&intents.every((intent): intent is MailExpansionIntent => intent.channel==='mail');
  let result:ProjectExpansion;
  if(mailOnly){
   result=await privately(Math.max(projectCalls-1,left()-deliveryCalls),allowance=>work.expandMail(project,intents,scheduledTime,allowance,!due.webhooks),expanded=>expanded.calls);
  } else result=await expandProjectAlerts(metered,project,intents,now,service,fits);
  expandedMail ||= result.mail;
  deliveryChanged ||= result.changed;
  if(!result.complete)break;
  const webhooks=due.webhooks||result.webhook?(await s(metered.DB,`SELECT d.id FROM integration_deliveries d JOIN alert_intents i ON i.id=d.id AND d.namespace='spool.'||i.project WHERE i.project=? AND i.state<>'snoozed' AND d.state='queued' AND d.next_at<=? AND d.attempts<d.max_attempts ORDER BY d.next_at,d.id LIMIT 30`,project,now()).all<{id:string}>()).results:[];
  let sent=0;
  for(const delivery of webhooks){
   if(!fits('webhook',webhookCalls))break;
   await (await service()).dispatch(delivery.id);sent++;
  }
  if(sent)deliveryChanged=true;
  webhooksSent+=sent;
  if(sent<webhooks.length)break;
  if(!mailOnly||due.webhooks)await advanceProject(metered.DB,project).run();
 }
 if(due.oncall){
  const pages=await oncallPages();
  // A page that is waiting goes first. One webhook and one settlement together would pass the free plan's calls.
  if(!webhooksSent&&oncallRoom(settleCalls+deliveryCalls))await pages.settlePage(metered,now());
  if(share.last(ownerCalls+deliveryCalls))await pages.tellOwner(metered,now());
 }
 if(due.mail||expandedMail){
  const ask=share.mayAsk('agentMail');
  if((await privately(Math.max(deliveryCalls-1,left()-1),allowance=>work.deliverMail(now(),allowance,ask),mail=>mail.calls)).asks)share.asksLater('agentMail');
 }
 const changed=!!(due.history||due.recoverMail||due.providerEvents||due.hold||due.mail||deliveryChanged||released||newAlerts);
 if(changed)await synchronizeHistory(metered,now(),true);
 return changed;
}
// The spike stage's floor: its rule list, one aggregate count and one commit, with room for one measured window.
const spikeCalls=6;
