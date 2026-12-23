import api from '../api';
import { installerGrantId } from './installer/authority';
import { triageListing } from './issue-triage';
import { standingDatabase } from './standing';
import { isOncall } from '../alerts/oncall';
import type { Bindings } from '../../auth/bindings';
import { ToolRefusal, type ToolContext,type UndoContext } from '../../modules/agent-door/index.ts';
import { admitsAgentRequest,withAgentAuthority,withReviewerAuthority } from './native-authority';
import { runAuditScope } from '../audit/context';
import { auditLabelFromLookup, auditLabelStatements, subjectBinding } from '../audit/identity';
import { classifyRequest } from '../audit/classify';
import { issueProjection } from '../agent-projection';
import { dsnOf, keyPlace } from '../sentry/dsn';

type Args=Record<string,any>;
// Setup refusals name the way forward. None of them is a stale revision.
const setupHelp:Record<string,string>={
 first_project_already_exists:'Read spool.projects.list. Pass an existing id that has no key as projectId, or call spool.projects.create and connect the id it returns.',
 project_conflict:'This project already has a key, or its name, release, build or website differs. Check the name in spool.projects.list and keys in spool.credentials.list. Use spool.credentials.create to add a key.',
 browser_origin_budget:'This project already allows 20 websites. A person can remove one in Settings.',
 workspace_conflict:'Read organization.name with spool.access.read and pass it as workspace.',
 key_conflict:'This key is already on record for another use or has been retired. Generate a new random key.',
};
const e=(value:unknown)=>encodeURIComponent(String(value));
/** An agent names the conditions it means to change. What a rule already filters on stays, so turning
 * one off and on again cannot make it alert on more. */
async function ruleConditions(env:Bindings,a:Args) {
 const row=a.id?await env.DB.prepare('SELECT config FROM alert_rule_configs WHERE project=? AND rule_id=?').bind(a.project,a.id).first<{config:string}>():null;
 const saved=row?JSON.parse(row.config):undefined;
 if(!a.conditions||saved?.metric==='aggregate')return saved;
 const {minUsers,environment,level}=a.conditions,{minUsers:_minUsers,...kept}=saved??{metric:'count',filters:{},tagKeys:[]};
 const {environment:_environment,level:_level,levelMatch:_levelMatch,...filters}=kept.filters;
 return {...kept,filters:{...filters,...environment===undefined?{}:{environment},...level===undefined?{}:{level,levelMatch:'gte'}},...minUsers===undefined?{}:{minUsers}};
}
export function nativePath(route:string,a:Args) {
 const p=`/api/projects/${e(a.project)}`;
 switch(route){
 case 'connect':return '/api/organization/projects';
 case 'projects': return '/api/projects';
 case 'project-origins':return `${p}/browser-origins`;
 case 'intake-proof':return `${p}/intake-proof`;
 case 'dry-run':return `${p}/dry-runs`;
 case 'issues':case 'outcomes':case 'releases':case 'deployments':return `${p}/${route}`;
 // Suggesting a rule needs only the evidence it is based on.
 case 'scrubbing-proposal':return `${p}/issues`;
 case 'issue':return `${p}/issues/${e(a.issue)}`;
 case 'packet':return `${p}/issues/${e(a.issue)}/packet`;
 case 'assignment-members':return `${p}/assignment-members`;
 case 'issue-assignment':return `${p}/issues/${e(a.issue)}/assignment`;
 case 'issue-priority':return `${p}/issues/${e(a.issue)}/priority`;
 case 'issue-comment':return `${p}/issues/${e(a.issue)}/comments`;
 case 'issue-discussion':return `${p}/issues/${e(a.issue)}/discussion`;
 case 'corrections':return `${p}/corrections`;
 case 'proposals':return `${p}/grouping-proposals`;
 case 'proposal':return `${p}/grouping-proposals/${e(a.id)}`;
 case 'grouping-preview':return `${p}/corrections/preview`;
 case 'grouping-apply':case 'grouping-undo':return `${p}/corrections/${e(a.id)}/${route.split('-')[1]}`;
 case 'reproducers':case 'repairs':case 'fixes':return `${p}/${route}${a.issue?'?issue='+e(a.issue):''}`;
 case 'reproducer-claim':return `${p}/reproducers/${e(a.id)}/claim`;
 case 'reproducer-run':return `${p}/reproducers/${e(a.id)}/runs`;
 case 'repair-check':return `${p}/repairs/${e(a.id)}/checks`;
 case 'repair-fact':return `${p}/repairs/${e(a.id)}/facts`;
 case 'fix-advance':return `${p}/fixes/${e(a.id)}/advance`;
 case 'occurrence':return `${p}/occurrences?eventId=${e(a.eventId)}`;
 case 'issue-search':case 'issue-export':case 'occurrence-export':case 'occurrences':case 'feedback-reports':case 'release-health':return `${p}/${route}`;
 case 'affected-users':return a.from===undefined?`${p}/issues/${e(a.issue)}/affected-users`:`${p}/issue-search`;
 case 'notifications':return `${p}/alerts`;
 case 'destinations':case 'oncall-destination':return `${p}/alerting/destinations`;
 case 'alert-review':return `${p}/alerting/destinations/${e(a.id)}/review`;
 case 'alerts':case 'alert-create':return `${p}/alerting/rules`;
 case 'alert-preview':return `${p}/alerting/rules/preview`;
 case 'alert':return `${p}/alerting/rules/${e(a.id)}`;
 case 'alert-test':return `${p}/alerting/destinations/${e(a.id)}/test`;
 case 'followup':return `${p}/follow-up/alternate`;
 case 'access':return '/api/organization';
 case 'access-member':return `/api/organization/members/${e(a.id)}`;
 case 'credentials':case 'credential-create':return `${p}/keys`;
 case 'credential':return `${p}/keys/${e(a.id)}`;
 case 'retention-preview':return `${p}/retention-policy/preview`;
 case 'retention':return `${p}/retention-policy`;
 case 'erasure-resume':return `/api/erasures/${e(a.id)}/resume`;
 case 'privacy':return `${p}/erasure`;
 default:throw new ToolRefusal('tool_not_found');
 }
}
async function withDsn(env:Bindings,projects:any[]){
 const {results}=await env.DB.prepare('SELECT project,id FROM sentry_project_aliases').all<{project:string;id:number}>(),ids=new Map(results.map(row=>[row.project,row.id]));
 return projects.map(row=>ids.has(row.id)?{...row,sentry_dsn:dsnOf(env.AUTH_ORIGIN,keyPlace,ids.get(row.id)!)}:row);
}
/** Read current native route authority without executing its handler. This
 * also guards retained idempotent results after a sponsor's role narrows. */
export async function authorizeNative(env: Bindings, route:string,method:string,args:Args,ctx:ToolContext):Promise<void> {
 const a={...args};
 if(route==='credential'){
  const row=await env.DB.prepare('SELECT project FROM credentials WHERE hash=?').bind(a.id).first<{project:string}>();
  if(!row)throw new ToolRefusal('not_found');a.project=row.project;
 }
 if(['privacy','erasure-resume'].includes(route)&&ctx.person.role!=='owner')throw new ToolRefusal('not_found');
 const request=new Request(new URL(nativePath(route==='issue'&&method==='GET'?'packet':route,a),env.AUTH_ORIGIN),{method});
 try{
  const permitted=await admitsAgentRequest(request,env,ctx);
  if(!permitted)throw new ToolRefusal('not_found');
 }catch(cause){if(cause instanceof ToolRefusal)throw cause;throw new ToolRefusal('not_found');}
}
export async function nativeCall(env: Bindings, route:string,method:string,args:Args,ctx:ToolContext|UndoContext,tool:string):Promise<any> {
 const a={...args};
 if(ctx.agent && installerGrantId(ctx.clientId) && method==='GET'){
  if(route==='projects'||route==='credentials')return triageListing(env,route,a.project,ctx);
 }

 if(route==='credential'){
  const row=await env.DB.prepare('SELECT project FROM credentials WHERE hash=?').bind(a.id).first<{project:string}>();
  if(!row)throw new ToolRefusal('not_found');a.project=row.project;
 }
 const path=route==='issue'&&method==='GET'?nativePath('packet',a)+'?view=issue':route==='deployments'&&method==='POST'?nativePath('releases',a):route==='followup'&&method==='GET'?`/api/projects/${e(a.project)}/follow-up`:nativePath(route,a);
 const url=new URL(path,env.AUTH_ORIGIN);
 if(method==='GET'){
  const query=['state','limit','q','sort','cursor','order','from','to','since','environment','format'];
  if(route==='fixes')query.push('id');
  const impact=route==='affected-users'&&a.from!==undefined;
  if(route==='issue-search'||impact)query.push('status','release');
  if(route==='occurrences')query.push('release');
  if(['occurrences','feedback-reports'].includes(route)||impact)query.push('issue');
  for(const key of query)if(a[key]!==undefined)url.searchParams.set(key,String(a[key]));
 }
 const {project:_,id:_id,issue:_issue,...body}=a;
 if(route==='issue'&&method==='PATCH'&&a.resolution){
  body.resolution=a.resolution.mode;
  body.release=a.resolution.release;
 }
 if(route==='alert-preview'&&a.id)body.ruleId=a.id;
 if(['alert-preview','alert-create','alert'].includes(route)){const config=await ruleConditions(env,a);delete body.conditions;if(config)body.config=config;}
 if(route==='oncall-destination')Object.assign(body,{kind:'oncall',generateKey:true});
 if(route==='fix-advance'){const row=await env.DB.prepare('SELECT revision FROM fix_workflows WHERE project=? AND id=?').bind(a.project,a.id).first<{revision:number}>();if(!row)throw new ToolRefusal('not_found');body.revision=row.revision;}
 if(route==='project-origins'&&method!=='GET'){body.origin=a.website;delete body.website;}
 if(route==='projects'&&method==='POST')body.id=crypto.randomUUID();
 if(route==='deployments'&&method==='POST'){for(const key of Object.keys(body))delete body[key];Object.assign(body,{name:a.release,build:a.build,manifest:a.manifest});}
 if(['repairs','fixes'].includes(route)&&method!=='GET'&&a.issue)body.issue=a.issue;
 if(['grouping-apply','grouping-undo'].includes(route))body.confirm=true;
 if(route==='privacy'&&method==='POST'){body.confirm=a.project;body.planHash=a.planHash;}
 if(route==='retention'&&method==='PUT')body.confirmation='SHORTEN RETENTION';
 const request=new Request(url,{method,headers:{'content-type':'application/json'},...method==='GET'?{}:{body:JSON.stringify(body)}});
 const operation={id:crypto.randomUUID(),tool,project:(route==='connect'?a.projectId:a.project)??null,target:String(a.issue??a.id??a.name??a.project??'installation')};
 const door=classifyRequest(request);
 const actorKind=ctx.agent?'agent':ctx.person.role==='owner'?'owner':'member';
 const subjectKind=door?.kind??'project';
 const binding=door?subjectBinding(subjectKind,door.project?JSON.stringify([door.project,door.subject]):door.subject,door.project):subjectBinding(subjectKind,String(a.project??'installation'),a.project);
 const labels=(await Promise.all([
  auditLabelStatements(env.DB,{kind:actorKind,authority:ctx.agent?.id??ctx.person.id,owner:ctx.person.id,project:a.project}),
  auditLabelStatements(env.DB,binding),
 ])).flat();
 // A person who approved a paging rule approved its pages: they go out as that person's rule, not as new agent calls
 // that would wait for a yes at night. A rule no person approved stays with its agent, its policy and Pause.
 const personsRule='approvers' in ctx&&ctx.approvers.length>0&&['alert','alert-create'].includes(route)&&isOncall(String(a.destination));
 const nativeEnv=ctx.agent&&method!=='GET'&&!personsRule&&['alert','alert-create','followup','retention'].includes(route)?{...env,DB:standingDatabase(env.DB,route,a,ctx as ToolContext)}:env;
 const work=async([,actorLookup,,subjectLookup]:D1Result[])=>runAuditScope({
  actor:{kind:actorKind,label:auditLabelFromLookup(actorLookup)},action:door?.action??'private.action',
  subject:{kind:subjectKind,label:auditLabelFromLookup(subjectLookup)},projectLabel:null,
 },()=>Promise.resolve(api.fetch(request,nativeEnv)));
 const response=ctx.agent?await withAgentAuthority(request,env,ctx as ToolContext,operation,work,labels):await withReviewerAuthority(request,env,ctx.person.id,work,labels);
 if(response.ok&&route==='issue-export'&&a.format==='csv')return {format:'csv',content:await response.text()};
 let value:any;try{value=await response.json();}catch{throw new ToolRefusal('native_unavailable');}
 if(route==='occurrence'&&[401,403,404].includes(response.status))throw new ToolRefusal('not_found');
 if(!response.ok && (route==='fixes'||route==='fix-advance') && ['fix_workflow_budget','fix_outcome_uncertain'].includes(value?.code))
  throw new ToolRefusal(value.code,value.error,{reason:value.error});
 if(!response.ok&&typeof value?.error==='string'&&Object.hasOwn(setupHelp,value.error))
  throw new ToolRefusal(value.error,undefined,{status:response.status,reason:value.error,next:setupHelp[value.error]});
 if(!response.ok)throw new ToolRefusal([401,403,404].includes(response.status)?'not_found':response.status===409?'revision_conflict':'native_refused','Native action refused',{status:response.status,reason:typeof value?.error==='string'?value.error:undefined});
 if(route==='issue-assignment')return {issue:value.issue,member:value.member,revision:value.revision};
 if(route==='issues')value=value.map(issueProjection);
 if(['issue-search','issue-export'].includes(route)&&Array.isArray(value.rows))value={...value,rows:value.rows.map(issueProjection)};
 if(route==='access'&&method==='GET'&&a.id){
  const member=value.members.find((row:any)=>row.id===a.id);if(!member)throw new ToolRefusal('not_found');
  value={...value,members:[member]};
 }
 if(route==='repairs'&&method==='GET'&&a.id){
  const repair=value.repairs.find((row:any)=>row.id===a.id);if(!repair)throw new ToolRefusal('not_found');
  value={available:1,repairs:[repair]};
 }
 if(route==='affected-users'){const {rows,...counts}=value;value=counts;}
 if(route==='projects'&&method==='POST'){const {ingestKey,dsn,...safe}=value;value=safe;}
 if(route==='projects'&&method==='GET')value=await withDsn(env,value);
 if(route==='credentials')value=value.filter((row:any)=>row.revoked===null&&!row.stopped);
 if(route==='deployments'&&method==='GET'){
  const releases=await nativeCall(env,'releases','GET',a,ctx,tool);
  const observed=releases.flatMap((release:any)=>JSON.parse(release.deployments??'[]').map((manifest:any)=>({id:`${release.name}:${manifest.environment}`,release:release.name,manifest,kind:'observed_deployment',authority:'Records an observed fact; does not deploy.'})));
  value={...value,rows:[...(value.rows??[]),...observed]};
 }
 if(route==='deployments'&&method==='POST')value={id:`${a.release}:${a.manifest.environment}`,release:a.release,manifest:value.manifest,kind:'observed_deployment',authority:'Records an observed fact; does not deploy.'};
 // Run tokens and source modules remain in the native connector door.
 if(route==='reproducer-run')value={...value,state:'queued',execution:'Use only this native single-use isolated runner handoff. Queued is not reproduced.'};
 return value;
}
