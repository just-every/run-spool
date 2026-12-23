import { metricConfig, metricMeasure } from './metric-rules';
import { hasNativeEffect, type NativeAuthority } from '../agent-door/native-authority';
import {primaryShortIdSql} from '../short-ids/lookup';
import {scrubbingSnapshot,scrubbingFence} from '../scrubbing/model';
import { canonical,hash } from '../privacy';
import { readIdentityPolicy,identityFields } from '../identities/policy';
import { identityPolicyFence } from '../identities/policy';
import { ownerBatch } from '../owner-authority';
import { configSql, statement as s,type AlertEnvironment } from './types';
import { keepFilters,ruleInput } from './rules';
import { eventFilter,eligibleEvent,ruleConfig,userKey } from './filters';
import { decision } from './measure';
import { isOncall } from './oncall';
import { hitPeople } from './oncall-watch';
export async function ruleDigest(b:any,revisions?:unknown){const {previewToken,...value}=b;return hash(canonical({value,...revisions?{scrubbing:revisions}:{}}))}
export async function previewRule(env:AlertEnvironment,session:NativeAuthority,project:string,raw:any){
 const {ruleId,...value}=raw,b=ruleInput(await keepFilters(env,project,ruleId,value),env,project,!!ruleId),config=b.kinds==='["metric"]'?metricConfig(JSON.parse(b.config)):ruleConfig(JSON.parse(b.config)),policy=await readIdentityPolicy(env.DB,project),time=Date.now(),end=Math.floor(time/b.windowMs)*b.windowMs,from=end-90*86400000;
 const cleanup=hasNativeEffect(session,'spool.alerts.preview')?[]:[s(env.DB,'DELETE FROM alert_rule_previews WHERE project=? AND created<?',project,time-86400000)];
 if(config.metric==='aggregate'){
  const metricEnd=Math.floor(time/60000)*60000,measurement=await metricMeasure(env.DB,project,config,metricEnd-b.windowMs,metricEnd);
  const refusal=config.dataset==='sessions'&&!await s(env.DB,'SELECT 1 FROM health_sessions WHERE project=? UNION ALL SELECT 1 FROM health_aggregates WHERE project=? LIMIT 1',project,project).first()?'Session condition unavailable: project has no session data':null;
  const userRefusal=config.aggregate==='users' && (identityFields.every(k=>policy.policy[k]==='drop') ||
   !await s(env.DB,`SELECT 1 FROM events e LEFT JOIN event_identities x ON x.project=e.project AND x.event=e.id AND x.occurrence=e.occurrence WHERE e.project=? AND ${userKey} IS NOT NULL LIMIT 1`,project).first())
   ? 'User condition unavailable: retained events have no usable user key' : null;
  const scrubbing=await scrubbingSnapshot(env.DB,project),revisions={project:scrubbing.revision,installation:scrubbing.installationRevision},token=crypto.randomUUID();
  await ownerBatch(env.DB,session,[scrubbingFence(env.DB,project,revisions.project),scrubbingFence(env.DB,null,revisions.installation),identityPolicyFence(env.DB,project,policy.revision),...cleanup,...userRefusal?[]:[s(env.DB,'INSERT INTO alert_rule_previews VALUES(?,?,?,?,?,?)',token,project,ruleId??null,await ruleDigest(b,revisions),policy.revision,time)]]);
  return {token:refusal||userRefusal?null:token,refusal:refusal??userRefusal,owner:'Installation owner',destination:b.destination,window:{from:metricEnd-b.windowMs,to:metricEnd,durationMs:b.windowMs},matchedEvents:measurement.samples,transitions:[],decisions:[{...measurement,start:metricEnd-b.windowMs,end:metricEnd,metric:config.aggregate,issue_title:'Project metric',fired:false}],coverage:'Project-wide retained observations only; missing transaction or session samples leave status unchanged. Error counts are not extrapolated.'};
 }
 const f=eventFilter(config),rows=(await s(env.DB,`SELECT e.issue,CAST(e.received/? AS INTEGER)*? start,COUNT(*) count FROM events e WHERE e.project=? AND e.received>=? AND e.received<? AND ${eligibleEvent()} AND ${f.sql} GROUP BY e.issue,start ORDER BY start DESC,e.issue LIMIT 100`,b.windowMs,b.windowMs,project,from,end,...f.args).all<any>()).results;
 let refusal:string|null=null;
 if(config.metric==='users'||config.minUsers!==undefined){
  if(identityFields.every(k=>policy.policy[k]==='drop'))refusal='User condition unavailable: identity policy drops every user key';
  else if(!(await s(env.DB,`SELECT 1 FROM events e LEFT JOIN event_identities x ON x.project=e.project AND x.event=e.id AND x.occurrence=e.occurrence WHERE e.project=? AND ${userKey} IS NOT NULL LIMIT 1`,project).first()))refusal='User condition unavailable: retained events have no user key';
 }
 if(config.metric==='session_percent'&&!await s(env.DB,'SELECT 1 FROM health_sessions WHERE project=? UNION ALL SELECT 1 FROM health_aggregates WHERE project=? LIMIT 1',project,project).first())refusal='Session condition unavailable: project has no session data';
 const decisions=[];
 if(b.kinds.includes('spike'))for(const row of rows)decisions.push(await decision(env.DB,project,config,row.issue,row.start,row.start+b.windowMs,b.threshold));
 const transitions=decisions.filter(d=>d.fired);
 if(JSON.parse(b.kinds).some((k:string)=>k!=='spike')){
  const facts=(await s(env.DB,`SELECT a.issue,a.kind,e.received,e.payload FROM alerts a JOIN events e ON e.project=a.project AND e.id=json_extract(a.payload,'$.trigger.event') AND e.occurrence=json_extract(a.payload,'$.trigger.occurrence') WHERE a.project=? AND a.kind IN (SELECT value FROM json_each(?)) AND e.received>=? AND e.received<? AND ${eligibleEvent()} AND ${f.sql}
   ${config.minUsers?`AND (${hitPeople('a.project','a.issue','a.created-60000','a.created+86400000',f.sql)})>=?`:''} GROUP BY a.id ORDER BY a.created DESC LIMIT 100`,project,b.kinds,from,end,...f.args,...config.minUsers?[...f.args,config.minUsers]:[]).all<any>()).results;
  for(const fact of facts)transitions.push({start:Math.floor(fact.received/b.windowMs)*b.windowMs,end:Math.floor(fact.received/b.windowMs)*b.windowMs+b.windowMs,issue:fact.issue,count:1,reason:fact.kind,fired:true} as any);
 }
 const named=(await s(env.DB,`SELECT i.id,i.title,${primaryShortIdSql('i')} short_id FROM issues i WHERE i.project=? AND i.id IN (SELECT value FROM json_each(?))`,project,JSON.stringify([...new Set([...transitions,...decisions].map(row=>row.issue))])).all<any>()).results;
 for(const row of new Set([...transitions,...decisions])){const issue=named.find(issue=>issue.id===row.issue);Object.assign(row,{issue_short_id:issue?.short_id??null,issue_title:issue?.title??'Removed issue'})}
 const scrubbing=await scrubbingSnapshot(env.DB,project),revisions={project:scrubbing.revision,installation:scrubbing.installationRevision};
 const token=refusal?null:crypto.randomUUID();
 await ownerBatch(env.DB,session,[scrubbingFence(env.DB,project,revisions.project),scrubbingFence(env.DB,null,revisions.installation),identityPolicyFence(env.DB,project,policy.revision),...cleanup,...token?[s(env.DB,'INSERT INTO alert_rule_previews VALUES(?,?,?,?,?,?)',token,project,ruleId??null,await ruleDigest(b,revisions),policy.revision,time)]:[]]);
 // Quiet hours would hold these pages, so whoever sets the rule up sees them first.
 const quiet=isOncall(b.destination)?await s(env.DB,'SELECT timezone,quiet_start,quiet_end FROM alert_digest_settings WHERE project=? AND quiet_start IS NOT NULL',project).first<{timezone:string;quiet_start:number;quiet_end:number}>():undefined;
 return {token,refusal,...quiet===undefined?{}:{quietHours:quiet?{fromHour:quiet.quiet_start,toHour:quiet.quiet_end,timezone:quiet.timezone}:null},owner:'Installation owner',destination:b.destination,window:{from,to:end,durationMs:b.windowMs},matchedEvents:rows.reduce((n,r)=>n+r.count,0),transitions,decisions,coverage:'Retained complete windows, at most 100 issue/windows; transition history requires its retained trigger occurrence; historical imports never dispatch'};
}
export async function previewGuard(env:AlertEnvironment,project:string,id:string|null,b:any){
 if(!b.enabled)return [];
 const scrubbing=await scrubbingSnapshot(env.DB,project),revisions={project:scrubbing.revision,installation:scrubbing.installationRevision};
 const policy=await readIdentityPolicy(env.DB,project),digest=await ruleDigest(b,revisions);
 const preview=await s(env.DB,'SELECT id FROM alert_rule_previews WHERE id=? AND project=? AND rule_id IS ? AND digest=? AND policy_revision=? AND created>=?',b.previewToken??'',project,id,digest,policy.revision,Date.now()-86400000).first();
 if(!preview)throw new Error('Preview required or stale: rule or capture policy changed; preview again before enabling');
 return [scrubbingFence(env.DB,project,revisions.project),scrubbingFence(env.DB,null,revisions.installation),identityPolicyFence(env.DB,project,policy.revision),s(env.DB,'INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM alert_rule_previews WHERE id=? AND project=? AND rule_id IS ? AND digest=? AND policy_revision=?) THEN 1 ELSE 0 END',b.previewToken,project,id,digest,policy.revision),s(env.DB,'DELETE FROM alert_rule_previews WHERE id=?',b.previewToken)];
}
