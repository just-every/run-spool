import { auditedBatch, auditCommit } from '../audit/context';
import { auditLabels, serviceBinding, subjectBinding } from '../audit/identity';
import type { AlertEnvironment } from './types';
/** An alert automation's writes with their service audit, in one batch. */
export async function alertServiceBatch(env:AlertEnvironment,project:string,statements:D1PreparedStatement[]){
 const [actor,label]=await auditLabels(env.DB,[serviceBinding('alerts'),subjectBinding('project',project,project)]);
 return auditedBatch(env.DB,[...statements,auditCommit(env.DB,'changes()>0')],{actor:{kind:'service',label:actor},subject:{kind:'project',label},projectLabel:label,action:'automation.follow_up'});
}
