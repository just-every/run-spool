import type { DoorRequest } from '../../modules/import-kit/src/door/types.ts';
import { DoorError } from '../../modules/import-kit/src/door/protocol.ts';
import { authorized, planRow, sql } from '../../modules/import-kit/src/door/store.ts';
import { legacyAliasKeys } from './import-short-ids';
import { recoveryDependants } from './recovery-dependants';
import { projectUndoCheck } from './project-undo';
import { completedUndoGuard } from './owner-reads.server';

/** The caller has passed destructive policy. Constrain its execution to the
 * selected job even while rollback is interrupted between native batches. */
export async function delegatedRecovery(request:DoorRequest,planId:string,approvedRules?:'separate') {
 await authorized(request);
 const row=await planRow(request,planId);
 const {database:db,destination,ownerPrincipalId}=request.options;
 const operation='door:'+row.id;
 // A queued job may have committed before its plan association did.
 const job=await db.prepare(`SELECT id,state,fingerprint FROM ik_jobs
  WHERE destination=? AND principal_id=? AND operation_key=?`).bind(destination,ownerPrincipalId,operation)
  .first<{id:string;state:string;fingerprint:string}>();
 if (row.job_id && row.job_id!==job?.id) throw new DoorError('job_binding_mismatch',409);
 if (!job) {
  // The kit may cancel unpublished preparation only while there is still no job.
  return sql('NOT EXISTS(SELECT 1 FROM ik_jobs WHERE destination=? AND principal_id=? AND operation_key=?)',
   destination,ownerPrincipalId,operation);
 }
 const binding=sql(`EXISTS(SELECT 1 FROM ik_door_plans p JOIN ik_jobs j ON j.operation_key='door:'||p.id
  WHERE p.id=? AND p.installation_id=? AND p.namespace=? AND p.complete=1 AND p.fingerprint=?
  AND (p.job_id IS NULL OR p.job_id=j.id) AND j.id=? AND j.fingerprint=? AND j.principal_id=? AND j.destination=?)`,
  row.id,row.installation_id,row.namespace,row.fingerprint,job.id,job.fingerprint,ownerPrincipalId,destination);
 if (['rolled_back','undone'].includes(job.state)) return binding;
 const dependants=recoveryDependants(job.id);
 if (!await db.prepare('SELECT 1 WHERE '+dependants.sql).bind(...dependants.params??[]).first()) {
  throw new DoorError('native_edit_conflict',409);
 }
 const aliases=['undoing','rolling_back'].includes(job.state)?await legacyAliasKeys(request,job.id):undefined;
 const project=await projectUndoCheck(db,job.id,aliases,approvedRules);
 // Whole-job preflight checks local edits on the first completed call. Keep
 // checking dependants of remaining project deletions on every later batch.
 if (job.state!=='completed' && (await project.blocked()).length) throw new DoorError('native_edit_conflict',409);
 const safe=job.state==='completed' ? await completedUndoGuard(request,row,job,project,project.remaining) : project.remaining;
 return sql(`(${binding.sql}) AND (${safe.sql}) AND (${dependants.sql})`,...binding.params??[],...safe.params??[],...dependants.params??[]);
}
