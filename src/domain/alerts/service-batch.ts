import { auditCommit, auditContextStatements } from '../audit/context';
import { auditLabels, serviceBinding, subjectBinding } from '../audit/identity';
import type { AlertEnvironment } from './types';
/** One project's writes by an alert automation. The fact is recorded when the last of them changed something. */
export type ServiceWork={project:string;statements:D1PreparedStatement[]};
/** One call names the projects; every write after it is one call, however many projects it covers. Each project's
 * writes keep an audit fact of their own. Answers the results of each project's statements. */
export async function alertServiceWriter(env:AlertEnvironment,projects:string[]){
 const names=[...new Set(projects)];
 const [actor,...labels]=await auditLabels(env.DB,[serviceBinding('alerts'),...names.map(project=>subjectBinding('project',project,project))]);
 return async(work:ServiceWork[])=>{
  if(!work.length)return [];
  const results=await env.DB.batch<any>(work.flatMap(({project,statements})=>{
   const label=labels[names.indexOf(project)];
   const [open,close]=auditContextStatements(env.DB,{actor:{kind:'service',label:actor},subject:{kind:'project',label},projectLabel:label,action:'automation.follow_up'});
   return [open,...statements,auditCommit(env.DB,'changes()>0'),close];
  }));
  let from=0;
  return work.map(({statements})=>{const own=results.slice(from+1,from+1+statements.length);from+=statements.length+3;return own;});
 };
}
/** The writes of many projects in two calls. */
export async function alertServiceBatches(env:AlertEnvironment,work:ServiceWork[]){
 return work.length?(await alertServiceWriter(env,work.map(({project})=>project)))(work):[];
}
/** An alert automation's writes with their service audit, in one batch. */
export async function alertServiceBatch(env:AlertEnvironment,project:string,statements:D1PreparedStatement[]){
 return (await alertServiceBatches(env,[{project,statements}]))[0];
}
