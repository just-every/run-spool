import { auditedBatch, auditCommit } from '../audit/context';
import { serviceActor,auditSubject,projectAuditLabel } from '../audit/identity';
import type { AlertEnvironment } from './types';
/** An alert automation's writes with their service audit, in one batch. */
export async function alertServiceBatch(env:AlertEnvironment,project:string,statements:D1PreparedStatement[]){
 return auditedBatch(env.DB,[...statements,auditCommit(env.DB,'changes()>0')],{actor:await serviceActor(env.DB,'alerts'),subject:await auditSubject(env.DB,'project',project,project),projectLabel:await projectAuditLabel(env.DB,project),action:'automation.follow_up'});
}
