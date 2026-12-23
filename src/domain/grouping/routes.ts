import { ruleProposalStatements } from '../proposals/lifecycle';
import { AuthError } from '../../modules/operator-auth/index.mjs';
import { ownerProjectRouter,ownerWrites,jsonBody } from '../owner-router';
import { canonical,hash,normalize,grouping } from '../privacy';
import { captureGrouping } from '../bundle-grouping';
import { previewSentryGrouping } from './line-routes';
import { sentryGroupingInfo } from '../sentry/grouping';
import { readGroupingPolicy } from './policy';
import { groupingOutlook, outlookLines, signOutlook } from './outlook';
import { emptyGroupingPolicy, validateGroupingPolicy } from './rules';
export const groupingRoutes=ownerProjectRouter();
groupingRoutes.onError((error,c)=>{if(error instanceof AuthError)return c.json({error:error.code},error.status as any);throw error});
groupingRoutes.get('/',async c=>c.json(await readGroupingPolicy(c.env.DB,c.req.param('project')!)));
async function groupingVersions(db:D1Database,project:string):Promise<any[]>{
 const rows=await db.prepare("SELECT detail,created FROM audit WHERE project=? AND kind='grouping_rules_changed' ORDER BY json_extract(detail,'$.revision')").bind(project).all<any>();
 const versions=rows.results.map(row=>({...JSON.parse(row.detail),activated:row.created}));
 const proposals=await db.prepare("SELECT explanation,created FROM grouping_proposals WHERE project=? AND kind='rule' AND state IN ('approved','applied','undone') ORDER BY created").bind(project).all<any>();
 for(const row of proposals.results){const saved=JSON.parse(row.explanation).policy,existing=versions.find(v=>v.revision===saved.revision);if(existing&&!existing.policy)existing.policy=saved.before;}
 return versions;
}
groupingRoutes.get('/versions',async c=>c.json({versions:await groupingVersions(c.env.DB,c.req.param('project')!)}));
/** The rules as they were at an earlier revision. Revision 0 is the state before the first rule. */
export async function earlierGroupingPolicy(db:D1Database,project:string,revision:number){
 const policy=revision===0?emptyGroupingPolicy():(await groupingVersions(db,project)).find(version=>version.revision===revision)?.policy;
 if(!policy)throw new Error(`The grouping rules of revision ${revision} are no longer on record`);
 return validateGroupingPolicy(policy);
}
export async function previewGroupingPolicy(db:D1Database,project:string,policy:any,after=''){
 const snapshot=await readGroupingPolicy(db,project);
 const page=await db.prepare('SELECT id,occurrence,issue,payload,historical FROM events WHERE project=? AND id>? ORDER BY id LIMIT 101').bind(project,after).all<any>();
 const read=page.results.slice(0,100).map(row=>{
  const event=normalize(JSON.parse(row.payload)),grouping={revision:snapshot.revision+1,policy};
  return {row,event,candidate:event.sentry?normalize({...event,sentry:{...event.sentry,grouping}}):normalize({...event,grouping})};
 });
 const live=read.filter(({row,event})=>event.sentry&&!row.historical),sentry=await previewSentryGrouping(db,project,live.map(({candidate})=>candidate));
 const destinations=new Map(live.map(({row},index)=>[row.id,sentry[index]]));
 const rows=await Promise.all(read.map(async({row,event,candidate})=>{
  if(row.historical)return {event:row.id,occurrence:row.occurrence,issue:row.issue,eligible:false,reason:'Imported history keeps its source grouping'};
  const explanation=event.sentry?sentryGroupingInfo(candidate.sentry!):grouping(candidate);
  const captured=destinations.get(row.id)??await captureGrouping(db,project,candidate),basis=captured.basis,destination=await hash(project+':'+captured.fingerprint);
  return {event:row.id,occurrence:row.occurrence,issue:row.issue,eligible:true,destination,changed:row.issue!==destination,explanation:{...explanation,basis}};
 }));
 return ({revision:snapshot.revision,policy,policyDigest:await hash(canonical(policy)),scanned:rows.length,rows,next:page.results.length>100?rows.at(-1)!.event:null,behavior:'Preview only. Saving changes future intake; retained evidence moves only through an explicit split/merge correction.'});
}
groupingRoutes.post('/preview',async c=>{
 let input:any,policy;
 try{input=await jsonBody(c.req.raw,40000);policy=validateGroupingPolicy(input.policy);if(input.after!==undefined&&(typeof input.after!=='string'||!/^[\w.:-]{0,100}$/.test(input.after)))throw new Error('Invalid preview cursor');}catch(e){return c.json({error:(e as Error).message},400)}
 if(input.outlook===true){
  const project=c.req.param('project')!,outlook=await groupingOutlook(c.env.DB,project,policy);
  return c.json({...outlook,summary:outlookLines(outlook),token:await signOutlook(c.env.SESSION_SECRET,project,policy,outlook)});
 }
 const project=c.req.param('project')!,page=await previewGroupingPolicy(c.env.DB,project,policy,input.after??'');
 // The settings page asks for its first page by an empty cursor, and shows the outcome above the events.
 return c.json(input.after===''?{...page,summary:outlookLines(await groupingOutlook(c.env.DB,project,policy))}:page);
});
groupingRoutes.put('/',async c=>{
 const project=c.req.param('project')!;let input:any,policy;
 try{input=await jsonBody(c.req.raw,40000);if(!Number.isSafeInteger(input.revision)||input.revision<0||input.revision>=Number.MAX_SAFE_INTEGER)throw new Error('Expected current revision');
  if(input.restore===undefined)policy=validateGroupingPolicy(input.policy);
  else if(!Number.isSafeInteger(input.restore)||input.restore<0||input.restore>=input.revision)throw new Error('Expected an earlier revision to put back');
  else policy=await earlierGroupingPolicy(c.env.DB,project,input.restore);
 }catch(e){return c.json({error:(e as Error).message},400)}
 const revision=input.revision+1,time=Date.now();
 let proposalJobs;try{proposalJobs=await ruleProposalStatements(c.env.DB,project,policy,input.revision,c.get('ownerSession').kind==='agent')}catch(e){return c.json({error:(e as Error).message},409)}
 const result=await ownerWrites(c,[
 c.env.DB.prepare(`INSERT INTO grouping_policies(project,revision,policy,updated) SELECT ?,?,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM grouping_policies WHERE project=? AND revision=?) ON CONFLICT(project) DO UPDATE SET revision=excluded.revision,policy=excluded.policy,updated=excluded.updated WHERE grouping_policies.revision=? RETURNING revision`).bind(project,revision,JSON.stringify(policy),time,input.revision,project,input.revision,input.revision),
 c.env.DB.prepare("INSERT INTO audit SELECT ?,?,'grouping_rules_changed',?,? WHERE changes()=1").bind(crypto.randomUUID(),project,JSON.stringify({previousRevision:input.revision,revision,policy,policyDigest:await hash(canonical(policy))}),time),
 ...proposalJobs
 ]);
 return result[0].results.length?c.json({revision,policy}):c.json({error:'Grouping rule revision conflict',...await readGroupingPolicy(c.env.DB,project)},409);
});
