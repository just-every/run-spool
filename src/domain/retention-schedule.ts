import { dispatchStanding } from './agent-door/standing';
import type { Bindings } from '../auth/bindings';
import type { Room } from './scheduled/calls';
import {guard} from '../modules/portability/storage.mjs';
import {applyRetention} from './retention';
import {retentionCutoffs,retentionPolicyOf,retentionPolicyRow,type RetentionWindows} from './retention-policy';
import {serviceActor,auditSubject,projectAuditLabel,runAuditScope,auditedBatch} from './audit';
export const retentionBatchLimit=50;
// One project with rows to remove, and what the follow-up, mail and notices of the same run take after it.
const projectCalls=27,agentPause=5*60000;
export async function retentionRemaining(db:D1Database,project:string,c:RetentionWindows){
 const queries=[['events','received<?',[c.events]],['feedback','received<?',[c.feedback]],['health_sessions','updated<?',[c.sessions]],['exposures','last<?',[c.exposures]],['commits','received<? AND expired IS NULL AND COALESCE(message,author_name,author_email) IS NOT NULL',[c.commits]]] as const;
 const counts=await db.batch<{n:number}>(queries.map(([table,where,values])=>db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE project=? AND ${where}`).bind(project,...values)));
 return counts.reduce((total,result)=>total+result.results[0].n,0);
}
// A minute cron visits at most five due projects, and fewer when the run has little room left. Each visit removes at most
// fifty rows per type plus linked feedback (project cap 1,000); pending work resumes next cron.
// Where an agent set the policy, the agent door does the visit: `agent` says whether the run has room for that. With
// `turn`, the run is kept for one such visit. Returns whether a project was visited.
export async function scheduledRetention(db:D1Database,time:number,env?:Bindings,room:Room=()=>true,agent=()=>true,turn?:D1PreparedStatement):Promise<boolean>{
 if(!turn&&!room(projectCalls+1))return false;
 const day=Math.floor(time/86400000);
 const projects=(await db.batch<{id:string;agent:number}>([...turn?[turn]:[],db.prepare(`SELECT p.id,EXISTS(SELECT 1 FROM spool_agent_custody c WHERE c.kind='retention' AND c.id=p.id AND json_extract(c.principal,'$.revision')=policy.revision) agent FROM projects p LEFT JOIN retention_policies policy ON policy.project=p.id LEFT JOIN retention_runs r ON r.project=p.id
 WHERE COALESCE(policy.held,0)=0 AND (r.last_day IS NULL OR r.last_day<>?) AND COALESCE(r.lease_until,0)<=?
 AND EXISTS(SELECT 1 FROM oa_operators WHERE role='owner' AND status='active')
 AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete')
 ORDER BY ${turn?'agent DESC,':''}COALESCE(r.last_run,0),p.id LIMIT ${turn?1:5}`).bind(day,time)])).at(-1)!.results;
 let visited=false;
 for(const {id:project,agent:delegated} of projects){
  if(turn?!delegated:delegated?!agent():!room(projectCalls))continue;
  visited=true;
  const token=crypto.randomUUID();
  const [lease,saved]=await db.batch<any>([db.prepare(`INSERT INTO retention_runs(project,generation,last_run,lease_until,status) SELECT ?,?,?,?,'running' WHERE EXISTS(SELECT 1 FROM projects WHERE id=?) AND NOT EXISTS(SELECT 1 FROM retention_policies WHERE project=? AND held=1)
   ON CONFLICT(project) DO UPDATE SET generation=excluded.generation,last_run=excluded.last_run,lease_until=excluded.lease_until,status='running' WHERE retention_runs.lease_until<=? AND (retention_runs.last_day IS NULL OR retention_runs.last_day<>?) RETURNING generation`).bind(project,token,time,time+60000,project,project,time,day),retentionPolicyRow(db,project)]);
  if(!lease.results.length)continue;
  // A visit that removed nothing, because a person has to answer or the policy says no, would take every other run.
  const pause=delegated?time+agentPause:0;
  try{
   const policy=retentionPolicyOf(saved.results[0]);if(policy.held)throw new Error('retention_held');const cutoffs=retentionCutoffs(policy.windows,time);
   const before=await retentionRemaining(db,project,cutoffs);let remaining=before;
   if(remaining&&!(env&&(await dispatchStanding(env,'retention',project,()=>time)).owned)){
    const scope={actor:await serviceActor(db,'scheduled retention'),action:'retention.scheduled' as const,subject:await auditSubject(db,'project',project,project),projectLabel:await projectAuditLabel(db,project)};
    const scoped=new Proxy(db,{get(target,key){if(key==='batch')return async(statements:D1PreparedStatement[])=>{const fence=guard(target,"EXISTS(SELECT 1 FROM projects WHERE id=?) AND EXISTS(SELECT 1 FROM oa_operators WHERE role='owner' AND status='active') AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete') AND EXISTS(SELECT 1 FROM retention_runs WHERE project=? AND generation=?)",project,project,token);return (await auditedBatch(target,[fence,...statements],scope)).slice(1)};const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value}});
    await runAuditScope(scope,()=>applyRetention(scoped,project,cutoffs.events,cutoffs,retentionBatchLimit));
    remaining=await retentionRemaining(db,project,cutoffs);
   }else if(remaining){
    // A standing action may have pruned rows during its provider boundary.
    remaining=await retentionRemaining(db,project,cutoffs);
   }
   await db.prepare("UPDATE retention_runs SET last_day=?,last_run=?,lease_until=?,status=?,remaining=? WHERE project=? AND generation=?").bind(remaining?null:day,time,remaining&&remaining>=before?pause:0,remaining?'pending':'complete',remaining,project,token).run();
  }catch{
   await db.prepare("UPDATE retention_runs SET last_run=?,lease_until=?,status='failed',last_day=NULL WHERE project=? AND generation=?").bind(time,pause,project,token).run();
   console.error('Scheduled retention did not complete; the project remains pending');
  }
 }
 return visited;
}
