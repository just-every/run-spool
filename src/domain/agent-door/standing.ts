import { ToolRefusal, type CallResult, type Runtime, type ToolContext, type ToolDefinition } from '../../modules/agent-door/index.ts';
import { keptRecipients } from '../alerts/targets';
import { answeringMessage, attemptItem, closeOldMessages, itemOf, readyMessage, requestFor, settled, type MessageKind } from './standing-send';
import { rulingFor, rulingKey, rulingsFor, type Ruling, type Saved } from './rulings';
import type { MailAttribution } from '../alerts/mail-config';
import { messageClasses, messageSummary, recipientsOf, standingTool, type StandingYes } from './standing-yes';
import type { Bindings } from '../../auth/bindings';
import type { AlertEnvironment } from '../alerts/types';
import { withAgentAuthority, requestAuthority, type AgentAuthority } from './native-authority';
import { ownerBatch } from '../owner-authority';
import { auditLabelFromLookup, auditLabelStatements, subjectBinding } from '../audit/identity';
import { currentRoute } from '../follow-up/route';
import { runAuditScope } from '../audit/context';

type Environment = Bindings & AlertEnvironment;
type Kind = 'alert-mail' | 'alert-webhook' | 'followup' | 'retention';
const active = new WeakSet<D1Database>();
const standingScope=(kind:Kind)=>kind.startsWith('alert-')?'spool:alerts':kind==='followup'?'spool:followups':'spool:retention';
const titles:Record<Kind,string>={'alert-mail':'Send one alert message','alert-webhook':'Send one alert message',followup:'Send one follow-up message',retention:'Continue native standing work'};
const configs = {alert:['alert_rules','id'],followup:['follow_up_settings','project'],retention:['retention_policies','project']} as const;

/** The native configuration and its originating admission commit together.
 * A later person revision supersedes this binding rather than borrowing it. */
export function standingDatabase(db:D1Database, route:string, args:Record<string,any>, ctx:ToolContext, yes?:StandingYes):D1Database {
 const kind=route==='alert'||route==='alert-create'?'alert':route==='followup'?'followup':'retention';
 const [table,key]=configs[kind],written=new RegExp(`^(?:INSERT INTO|UPDATE) ${table}\\b`,'i');
 const principal={person:{id:ctx.person.id},agent:ctx.agent,scopes:ctx.scopes,clientId:ctx.clientId,consent:ctx.consent,operationId:ctx.operationId,idempotencyKey:ctx.idempotencyKey,...yes?{yes}:{}};
 return new Proxy(db,{get(target,property){
  if(property==='batch')return async(statements:D1PreparedStatement[])=>{
   // Native ownerBatch also performs empty admission batches. Only bind custody
   // in the transaction containing the actual configuration statement.
   const write=statements.find(statement=>written.test((statement as any).__standingSql??'')) as any;
   if(!write)return target.batch(statements);
   // A new rule has no id before its own insert, which binds it first.
   const id=String(key==='project'?args.project:args.id??write.__standingValues[0]);
   const binding=target.prepare(`INSERT INTO spool_agent_custody(kind,id,project,principal,actor)
    SELECT ?,?,?,json_set(?,'$.revision',revision),? FROM ${table} WHERE ${key}=? AND project=?
    ON CONFLICT(kind,id) DO UPDATE SET principal=excluded.principal,actor=excluded.actor`)
    .bind(kind,id,args.project,JSON.stringify(principal),JSON.stringify(ctx.actor),id,args.project);
   const result=await target.batch([...statements,binding]);return result.slice(0,-1);
  };
  if(property==='prepare')return (sql:string)=>{
   const mark=(statement:D1PreparedStatement,bound:unknown[]=[]):D1PreparedStatement=>new Proxy(statement,{get(object,key){
    if(key==='__standingSql')return sql;
    if(key==='__standingValues')return bound;
    if(key==='bind')return (...values:any[])=>mark(object.bind(...values),values);
    const value=Reflect.get(object,key,object);return typeof value==='function'?value.bind(object):value;
   }});
   return mark(target.prepare(sql));
  };
  const value=Reflect.get(target,property,target);return typeof value==='function'?value.bind(target):value;
 }});
}

async function job(env:Environment,kind:Kind,id:string) {
 const alert=`i.rule_id config_id,r.revision,r.name,i.body,i.channel,i.destination,max(i.created,coalesce((SELECT released_at FROM alert_suppressed WHERE delivery_id=i.id),0)) since`;
 const sql=kind==='alert-mail'?`SELECT j.id,j.project,j.attempts,j.state,j.next_at,j.code,${alert} FROM alert_mail_jobs j JOIN alert_intents i ON i.id=j.id JOIN alert_rules r ON r.id=i.rule_id AND r.project=i.project AND r.revision=i.rule_revision AND r.enabled=1 WHERE j.id=?`:
  kind==='alert-webhook'?`SELECT d.id,i.project,d.attempts,d.state,d.next_at,i.code,${alert} FROM integration_deliveries d JOIN alert_intents i ON d.id=i.id AND d.namespace='spool.'||i.project JOIN alert_rules r ON r.id=i.rule_id AND r.project=i.project AND r.revision=i.rule_revision AND r.enabled=1 WHERE d.id=?`:
  kind==='followup'?`SELECT n.id,n.project,n.attempts,n.state,n.next_at,n.code,n.body,n.channel,n.destination,NULL since,c.project config_id,c.revision FROM follow_up_notices n JOIN follow_up_settings c ON c.project=n.project AND c.destination=n.destination AND c.channel=n.channel WHERE n.id=? AND NOT EXISTS(SELECT 1 FROM spool_follow_up_alternates a WHERE a.project=n.project)`:
  `SELECT r.project id,r.project,r.generation item,r.project config_id,p.revision FROM retention_runs r JOIN retention_policies p ON p.project=r.project WHERE r.project=? AND r.status='running' AND p.held=0`;
 const configKind=kind.startsWith('alert-')?'alert':kind;
 const saved=await env.DB.prepare(`SELECT j.*,c.principal FROM (${sql}) j
  JOIN spool_agent_custody c ON c.kind=? AND c.id=j.config_id AND c.project=j.project`).bind(id,configKind).first<any>();
 if(!saved)return null;
 const {principal:value,...row}=saved,principal=JSON.parse(value);
 if(principal.revision!==row.revision)return null;
 return {...row,principal};
}

/** Whether the agent door already carries out this work with this database. */
export const inStandingWork=(db:D1Database)=>active.has(db);
/** What the given saved configurations may do now, by `rulingKey`. One a person saved is not listed. */
export async function savedRulings(env:Environment,rows:Saved[],now:()=>number) {
 const {spoolAgentOptions}=await import('./index.server'),options=spoolAgentOptions(env,undefined,now);
 return rulingsFor({options,tools:options.tools,now} as Runtime,rows);
}
/** Names the agent and the people behind a message Spool sends for an agent's rule. */
export const ruleAttribution=(ruling:Ruling):MailAttribution=>({preparedBy:ruling.agent,approvers:ruling.yes?.people??[]});
/** `owned` when the agent door dealt with the attempt: it asked a person, counted it, or held the message back.
 * Otherwise Spool sends it on its own path. */
export type Dispatched={owned:boolean;attribution?:MailAttribution};
/** `door` says whether the run has room to go through the agent door; without it the message stays queued as it is. */
export async function dispatchStanding(env:Environment,kind:Kind,id:string,now:()=>number=Date.now,known?:Ruling,door=()=>true):Promise<Dispatched> {
 if(active.has(env.DB))return {owned:false};
 const row=await job(env,kind,id);if(!row)return {owned:false};
 const ask=async(item:string)=>(await import('./index.server')).spoolAgentDoor(env,undefined,now).invoke(standingTool(kind),{id,item,idempotency_key:row.principal.idempotencyKey},row.principal);
 if(kind==='retention'){await ask(row.item);return {owned:true};}
 if(row.state!=='queued')return {owned:true};
 const time=now(),settle=async(result:{code?:string;until?:number})=>{await env.DB.batch(settled(env.DB,kind,row,result,time));return {owned:true};};
 let ruling=known;
 if(!ruling){
  const saved:Saved={kind:kind==='followup'?'followup':'alert',project:row.project,id:row.config_id,revision:row.revision,channel:row.channel};
  ruling=(await savedRulings(env,[saved],now)).get(rulingKey(saved))!;
  if(ruling.yes?.audience){
   const audience=await messageAudience(env,kind,row).catch(()=>null);
   if(!audience)return settle({code:'destination_unavailable'});
   ruling=rulingFor(ruling,audience);
  }
 }
 if(ruling.state==='itself'&&!ruling.counted)return {owned:false,attribution:ruleAttribution(ruling)};
 if(await closeOldMessages(env.DB,kind,row,ruling.revision,time))return {owned:true};
 if(ruling.state==='held')return settle({code:ruling.code!});
 if(ruling.state==='each'){
  const request=await requestFor(env.DB,kind,row,ruling.revision,time);
  if(request.state==='open')return settle({code:'approval_pending',until:request.until});
  if(request.state==='ended')return settle({code:request.code});
 }
 if(!door())return {owned:true};
 const result:CallResult=await ask(itemOf(row));
 if(result.outcome==='pending')return settle({code:'approval_pending',until:Date.parse(result.approval!.expires_at)});
 if(result.outcome!=='done')return settle({code:result.code});
 return {owned:true};
}
// A message nobody has said yes to comes first: it may have to ask. One whose rule may send by itself is left to the other runs.
const due=(table:string,intent:string)=>`SELECT q.id FROM ${table} q ${intent} AND json_extract(c.principal,'$.revision')=i.rule_revision
 WHERE i.state<>'snoozed' AND q.state='queued' AND q.next_at<=? ORDER BY json_extract(c.principal,'$.yes') IS NOT NULL,q.next_at,q.id LIMIT 3`;
const dueMessages:Record<MessageKind,string>={
 'alert-mail':due('alert_mail_jobs',"JOIN alert_intents i ON i.id=q.id JOIN spool_agent_custody c ON c.kind='alert' AND c.id=i.rule_id AND c.project=i.project"),
 'alert-webhook':due('integration_deliveries',"JOIN alert_intents i ON i.id=q.id AND q.namespace='spool.'||i.project JOIN spool_agent_custody c ON c.kind='alert' AND c.id=i.rule_id AND c.project=i.project"),
 followup:`SELECT q.id FROM follow_up_notices q JOIN spool_agent_custody c ON c.kind='followup' AND c.id=q.project WHERE q.state='queued' AND q.next_at<=? AND ${currentRoute('q')} ORDER BY q.next_at,q.id LIMIT 3`,
};
/** Takes one due message of a kind through the agent door, in a run that does nothing else. Says whether there was one. */
export async function standingTurn(env:Environment,kind:MessageKind,time:number,turn:D1PreparedStatement):Promise<boolean> {
 // A run can start late, and the policy must hold at the moment the door is asked.
 const started=Date.now(),now=()=>Math.max(Date.now(),time+Date.now()-started);
 const [,rows]=await env.DB.batch<{id:string}>([turn,env.DB.prepare(dueMessages[kind]).bind(now())]);
 for(const {id} of rows.results){
  let asked=false;await dispatchStanding(env,kind,id,now,undefined,()=>asked=true);
  if(asked)return true;
 }
 return false;
}
/** The people or place one message goes to. A team's message keeps the members it was prepared for. */
async function messageAudience(env:Environment,kind:MessageKind,row:{id:string;project:string;channel:string;destination:string}) {
 const kept=kind==='alert-mail'?await keptRecipients(env,row):null;
 return kept?.length?kept.map(member=>`member:${member.member}`):(await recipientsOf(env,row.project,row)).people.map(person=>person.key);
}

/** Every native write in the worker retains the same final authority fence and
 * named agent/approvers as an immediate native action. No session is minted. */
function workerDatabase(db:D1Database,actor:AgentAuthority):D1Database {
 return new Proxy(db,{get(target,key){
  if(key==='batch')return (statements:D1PreparedStatement[])=>ownerBatch(target,actor,statements);
  if(key==='prepare')return (sql:string)=>{
   const wrap=(statement:D1PreparedStatement):D1PreparedStatement=>new Proxy(statement,{get(object,key){
    if(key==='bind')return (...values:any[])=>wrap(object.bind(...values));
    if(/^(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql.trim())&&['run','all','first'].includes(String(key)))return async(column?:string)=>{
     const [result]=await ownerBatch(target,actor,[statement]);
     return key==='first'?(column?(result.results[0] as any)?.[column]:result.results[0]??null):result;
    };
    const value=Reflect.get(object,key,object);return typeof value==='function'?value.bind(object):value;
   }});return wrap(target.prepare(sql));
  };
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
}

export function standingTools(env:Environment):ToolDefinition[] {
 return (['alert-mail','alert-webhook','followup','retention'] as Kind[]).map(kind=>{
  // The door resolves the item when it admits the work and again right before the work starts. What it asks in between
  // is about that same message, so each resolution is one read. A send claims its message in the database itself.
  let resolved:{id:string;row:ReturnType<typeof job>}|undefined;
  const resolve=(id:string)=>(resolved={id,row:job(env,kind,id)}).row;
  const message=(id:string)=>resolved?.id===id?resolved.row:resolve(id);
  return {
  name:standingTool(kind),title:titles[kind],description:'Execute one retained native attempt under its original sponsor, consent and current company policy.',exposure:'invoke',
  scope:standingScope(kind),readOnly:false,
  inputSchema:{type:'object',additionalProperties:false,required:['id','item'],properties:{id:{type:'string'},item:{type:'string'}}},outputSchema:{type:'object'},
  classes:kind==='retention'?['live','destructive']:['live','external'],clauses:['BASE-AGENT-007','BASE-AGENT-011','BASE-AGENT-012'],
  async continuationItem(args){const row=await resolve(String(args.id));if(!row)return null;
   if(row.item===undefined?row.state!=='queued'||!attemptItem(row,args.item):args.item!==row.item)return null;
   return {id:String(args.item),operationId:row.principal.operationId};},
  async classify(args){const row=await message(String(args.id));if(!row)throw new ToolRefusal('not_found');return kind==='retention'?[{class:'live',facts:{measure:1,service:row.project}},{class:'destructive',facts:{measure:1}}]:messageClasses(row.project,row.channel);},
  async summary(args){const row=await message(String(args.id));
   // A request opened before messages were described by name keeps the text its approver was shown.
   if(!row||kind==='retention'||args.item===`${args.id}:${row.attempts+1}`)return {target:{id:String(args.id),name:kind},items:[`Native attempt ${args.item}`,`Project ${row?.project}`]};
   return messageSummary(env,kind,row);},
  async target(args){const row=await message(String(args.id));return row?{kind:kind==='retention'?'project':'delivery',id:String(args.id)}:null;},
  async run(args,ctx){
   const row=await message(String(args.id));if(!row||row.principal.operationId!==ctx.operationId)throw new ToolRefusal('operation_mismatch');
   // An answer that comes after the message was closed sends nothing, and says so.
   if(kind!=='retention'&&(row.state!=='queued'||ctx.approvers.length&&!await answeringMessage(env.DB,kind,row,String(args.item),ctx.now())))throw new ToolRefusal('message_closed');
   const path=kind.startsWith('alert-')?`alerting/rules/${encodeURIComponent(row.config_id)}`:kind==='followup'?'follow-up/alternate':'retention-policy';
   const request=new Request(new URL(`/api/projects/${encodeURIComponent(row.project)}/${path}`,env.AUTH_ORIGIN),{method:'PUT'});
   const labels=(await Promise.all([{kind:'agent',authority:ctx.agent.id,owner:ctx.person.id,project:row.project},subjectBinding('project',row.project,row.project)].map(binding=>auditLabelStatements(env.DB,binding)))).flat();
   return withAgentAuthority(request,env,ctx,{id:crypto.randomUUID(),tool:`spool.workers.${kind.replaceAll('-','_')}`,project:row.project,target:String(args.id)},async labels=>{
    const actor=await requestAuthority(request,env);if(!actor||actor.kind!=='agent')throw new ToolRefusal('not_found');
    const db=workerDatabase(env.DB,actor),workerEnv={...env,DB:db};active.add(db);
    const [agent,subject]=[labels[1],labels[3]].map(auditLabelFromLookup),projectLabel=subject;
    const scope={actor:{kind:'agent' as const,label:agent},action:kind==='retention'?'retention.scheduled' as const:'private.action' as const,subject:{kind:'project' as const,label:subject},projectLabel};
    try {await runAuditScope(scope,async()=>{
     if(kind!=='retention')await readyMessage(db,kind,row,ctx.now());
     if(kind==='alert-mail'){const {dispatchMail}=await import('../alerts/mail');await dispatchMail(workerEnv,ctx.now(),[String(args.id)],{preparedBy:ctx.actor,approvers:ctx.approvers});}
     else if(kind==='alert-webhook'){const {webhookService}=await import('../alerts/webhook.server');await webhookService(workerEnv,row.project,ctx.now).dispatch(String(args.id));}
     else if(kind==='followup'){const {dispatchNotices}=await import('../follow-up/notices');await dispatchNotices(workerEnv,ctx.now(),[String(args.id)],{preparedBy:ctx.actor,approvers:ctx.approvers});}
     else {const {readRetentionPolicy,retentionCutoffs}=await import('../retention-policy');const {applyRetention}=await import('../retention');const {retentionBatchLimit}=await import('../retention-schedule');
      const policy=await readRetentionPolicy(db,row.project);if(policy.held||policy.revision!==row.revision)throw new ToolRefusal('revision_conflict');
      const cutoffs=retentionCutoffs(policy.windows,ctx.now());await applyRetention(db,row.project,cutoffs.events,cutoffs,retentionBatchLimit,policy);
     }
    });return {result:{id:String(args.id),item:String(args.item),state:'attempted'}};
    }finally{active.delete(db);}
   },labels);
  },
 };});
}
