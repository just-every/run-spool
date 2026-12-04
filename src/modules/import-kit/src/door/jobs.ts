import { createD1ImportJob, readD1ImportJob } from '../d1/jobs.ts';
import type { ImportJob } from '../types.ts';
import { applyD1ImportBatches } from '../d1/apply.ts';
import { rollbackD1Import, undoD1Import } from '../d1/reverse.ts';
import { loadPlans } from '../d1/plans.ts';
import type { DoorPlanRow, DoorRequest, DoorSnapshot } from './types.ts';
import { kitContext, reserveApply } from './authority.ts';
import { gonePage, reportPage, requireReportPages } from './record-reads.ts';
import { indexedUndoGuard } from './record-custody.ts';
import { inspectRecords } from './inventory.ts';
import { DoorError } from './protocol.ts';
import { assertion, authorized, fenced, lineage, loadSnapshot, planRow, snapshotHeld, sql, transact } from './store.ts';
import { text } from './uploads.ts';
import { approvalCaption, failedPlan, recordApplyFailure, requireNewPlan } from './failures.ts';
import { sizeLimitError } from './limits.ts';
import { D1RequestLimitError } from '../d1/budget.ts';

/** Whether this kit job holds the plan the owner reviewed. A person's erasure
 * re-fingerprints the job's plan and keeps the reviewed fingerprint inside it. */
async function reviewedJob(request: DoorRequest, row: DoorPlanRow, job: Record<string,any>): Promise<boolean> {
  if (job.fingerprint === row.fingerprint) return true;
  const plan = (await loadPlans([job],request.options.database,request.options.targets.planCodec)).get(job.id);
  return plan?.erasure?.reviewedFingerprint === row.fingerprint;
}
/** The kit context for a plan's own job. It needs no snapshot, so it still
 * works after an erasure withdrew one; the kit job binds the same plan. An
 * erasure re-fingerprints the job, so reviewedJob, not the kit, binds it to
 * the reviewed fingerprint. */
async function jobContext(request: DoorRequest, row: DoorPlanRow & {job_id: string}) {
  const job = await request.options.database.prepare('SELECT id,namespace,mapping_version,destination,principal_id,operation_key,fingerprint,plan_json FROM ik_jobs WHERE id=?').bind(row.job_id).first();
  if (!job || job.destination !== request.options.destination || job.principal_id !== request.options.ownerPrincipalId
    || job.operation_key !== 'door:' + row.id || !await reviewedJob(request,row,job)) throw new DoorError('plan_custody_mismatch', 409);
  return {...kitContext(request, {id: row.id, kitNamespace: job.namespace, plan: {mappingVersion: job.mapping_version} as DoorSnapshot['plan']}), reviewedFingerprint: undefined};
}
/** Creation and indexing may be separate commits; the immutable operation key
 * makes a queued job recoverable even if its response or index update was lost. */
async function associated(request: DoorRequest, row: DoorPlanRow): Promise<DoorPlanRow> {
  if (row.job_id) return row;
  const job = await request.options.database.prepare('SELECT id,fingerprint,plan_json FROM ik_jobs WHERE destination=? AND principal_id=? AND operation_key=?')
    .bind(request.options.destination,request.options.ownerPrincipalId,'door:'+row.id).first();
  if (!job) return row;
  if (!await reviewedJob(request,row,job)) throw new DoorError('job_binding_mismatch',409);
  await transact(request.options.database,request.authority,[sql('UPDATE ik_door_plans SET job_id=? WHERE id=? AND job_id IS NULL',job.id,row.id)]);
  return {...row,job_id:job.id as string};
}
export async function apply(request: DoorRequest, input: Record<string,unknown>) {
  if (Object.keys(input).some(k=>!['planId','reviewedFingerprint'].includes(k))) throw new DoorError('invalid_apply_input',400);
  const row = await associated(request,await planRow(request,text(input.planId,'plan_id')));
  if (input.reviewedFingerprint !== row.fingerprint || request.access.fingerprint !== row.fingerprint) throw new DoorError('review_fingerprint_mismatch');
  const failure = await failedPlan(request,row.id);
  if (failure) requireNewPlan(row.id,failure);
  const current = await lineage(request);
  if (current.head_id === row.id && row.job_id) {
    const approval = await request.options.database.prepare('SELECT approval_id,approved_at FROM ik_door_approvals WHERE plan_id=?').bind(row.id).first();
    if (approval?.approval_id !== request.access.approvalRecordId || approval?.approved_at !== request.access.approvedAt) throw new DoorError('approval_mismatch');
    return {planId:row.id,job:await readD1ImportJob(row.job_id,await jobContext(request,{...row,job_id:row.job_id}))};
  }
  const snapshot = await loadSnapshot(request,row), context = kitContext(request,snapshot);
  if (request.options.indexedLineage && snapshot.standingApproval && (await gonePage(request,snapshot)).total) {
    throw new DoorError('catchup_requires_proposal:source_records_gone',409);
  }
  // The kit asserts the snapshot is still held at both ends of every batch.
  const result = await fenced(request,row.id,snapshotHeld(row.id),async()=>{
    await reserveApply(request,snapshot);
    let jobId = row.job_id;
    let created: ImportJob | null = null;
    // On resume, verify the saved association and use the kit's apply checks.
    // Reentering create here would scan the reviewed plan and job inventory
    // before apply reads and verifies them again.
    if (jobId) await jobContext(request,{...row,job_id:jobId});
    else {
      created = await createD1ImportJob(snapshot.plan,{...context,reversalPolicy:request.options.reversalPolicy
        ?? (typeof request.options.targets.preparePreservedUndo === 'function' ? 'preserve-conflicts' : 'strict')});
      jobId = created.id;
      await transact(request.options.database,request.authority,[
        sql('UPDATE ik_door_plans SET job_id=? WHERE id=? AND (job_id IS NULL OR job_id=?)',jobId,row.id,jobId),
        assertion(sql('EXISTS(SELECT 1 FROM ik_door_plans WHERE id=? AND job_id=?)',row.id,jobId)),
      ]);
    }
    let attempted = created;
    // A failure is recorded only while no erasure overtook the request and the
    // snapshot is held; otherwise the record batch is refused and the erasure's
    // 410 (snapshot_withdrawn or erased_during_request) answers instead.
    try { return await applyD1ImportBatches(jobId,context,job=>{attempted=job;}); }
    catch (error) {
      // A large job created in this request can leave too little of its budget
      // for a first batch: that batch refused before writing, so the queued job
      // answers and the next apply continues it.
      if (created && error instanceof D1RequestLimitError) return created;
      // A kit size or request limit refuses before its batch writes anything: it
      // answers the named 413 and is not an apply failure.
      if (sizeLimitError(error) || !attempted) throw error;
      return recordApplyFailure(request,snapshot,attempted,error);
    }
  });
  await lineage(request);
  return {planId:row.id,job:result};
}
export async function status(request: DoorRequest, input: Record<string,unknown>) {
  const row = await associated(request,await planRow(request,text(input.planId,'plan_id')));
  if (!row.job_id) {
    const snapshot = await loadSnapshot(request,row);
    request.options.observePlanSnapshot?.(snapshot);
  }
  const job = row.job_id ? await readD1ImportJob(row.job_id,await jobContext(request,{...row,job_id:row.job_id})) : null;
  await lineage(request);
  const approval = await request.options.database.prepare('SELECT owner,approved_at,approval_id,reviewer FROM ik_door_approvals WHERE plan_id=?').bind(row.id).first<{owner:string;approved_at:string;approval_id:string;reviewer:string}>();
  const failureCode = await failedPlan(request,row.id);
  return {planId:row.id,fingerprint:row.fingerprint,job,approval,failureCode,
    caption:approval?approvalCaption(approval,row.fingerprint,failureCode):null};
}
export async function reconcile(request: DoorRequest, input: Record<string,unknown>) {
  requireReportPages(request,input.cursor!==undefined);
  const row = await associated(request,await planRow(request,text(input.planId,'plan_id')));
  const paged=request.options.indexedLineage;
  let snapshot:DoorSnapshot|undefined;
  if (input.cursor === undefined) {
    snapshot=await loadSnapshot(request,row);
    if (!row.job_id || (await readD1ImportJob(row.job_id,kitContext(request,snapshot))).state!=='completed') throw new DoorError('import_not_completed',409);
    request.options.observePlanSnapshot?.(snapshot);
  } else {
    const job=await request.options.database.prepare('SELECT state FROM ik_jobs WHERE id=?').bind(row.job_id).first();
    if (job?.state!=='completed') throw new DoorError('import_not_completed',409);
    if (!(await request.options.database.prepare('SELECT 1 FROM ik_door_plan_chunks WHERE plan_id=? LIMIT 1').bind(row.id).first())) {
      throw new DoorError('snapshot_withdrawn',410,{planId:row.id});
    }
  }
  const current = await lineage(request);
  if (current.head_id!==row.id) throw new DoorError('import_superseded',409);
  const {records,total,next}=paged?await reportPage(request,row,input.cursor,snapshot):{records:snapshot!.records,total:snapshot!.records.length,next:undefined};
  requireReportPages(request,next!==undefined);
  const recordTotal=paged && snapshot ? total : undefined;
  if (snapshot && total<(snapshot.indexed?.records??snapshot.records.length)) throw new DoorError('import_lineage_incomplete',409);
  const report = await inspectRecords(request,records);
  await authorized(request);
  return {planId:row.id,fingerprint:row.fingerprint,bundleSha256:row.bundle_sha256,...report,...next?{cursor:next,...recordTotal!==undefined?{recordTotal}:{}}:{}};
}
/** RER's cleanup for a plan created only while checking an executor's report.
 * It can discard private plan custody, never a reviewed or published import. */
export async function cancel(request: DoorRequest, input: Record<string,unknown>) {
  const id = text(input.planId,'plan_id'), db = request.options.database;
  const row = await db.prepare(`SELECT p.job_id,
    EXISTS(SELECT 1 FROM ik_jobs j WHERE j.destination=? AND j.principal_id=? AND j.operation_key='door:'||p.id) AS has_job,
    EXISTS(SELECT 1 FROM ik_door_approvals a WHERE a.plan_id=p.id) AS has_approval,
    EXISTS(SELECT 1 FROM ik_door_apply_failures f WHERE f.plan_id=p.id) AS has_failure
    FROM ik_door_plans p WHERE p.id=? AND p.installation_id=? AND p.namespace=?`)
    .bind(request.options.destination,request.options.ownerPrincipalId,id,request.access.installationId,request.access.namespace)
    .first<{job_id:string|null;has_job:number;has_approval:number;has_failure:number}>();
  if (!row) throw new DoorError('plan_not_found',404);
  if (row.job_id || row.has_job || row.has_approval || row.has_failure) throw new DoorError('plan_cancel_refused',409);
  const clear = sql(`EXISTS(SELECT 1 FROM ik_door_plans p WHERE p.id=? AND p.installation_id=? AND p.namespace=? AND p.job_id IS NULL
    AND NOT EXISTS(SELECT 1 FROM ik_jobs j WHERE j.destination=? AND j.principal_id=? AND j.operation_key='door:'||p.id)
    AND NOT EXISTS(SELECT 1 FROM ik_door_approvals a WHERE a.plan_id=p.id)
    AND NOT EXISTS(SELECT 1 FROM ik_door_apply_failures f WHERE f.plan_id=p.id))`,
    id,request.access.installationId,request.access.namespace,request.options.destination,request.options.ownerPrincipalId);
  try {
    await transact(db,request.authority,[
      assertion(clear),
      sql('UPDATE ik_door_namespaces SET pending_id=NULL WHERE installation_id=? AND namespace=? AND pending_id=?',request.access.installationId,request.access.namespace,id),
      sql('DELETE FROM ik_d1_staging WHERE destination=? AND principal_id=? AND operation_key=?',request.options.destination,request.options.ownerPrincipalId,'door:'+id),
      sql('DELETE FROM ik_door_plan_chunks WHERE plan_id=?',id),
      sql(`DELETE FROM ik_door_plans WHERE id=? AND job_id IS NULL
        AND NOT EXISTS(SELECT 1 FROM ik_jobs j WHERE j.destination=? AND j.principal_id=? AND j.operation_key='door:'||ik_door_plans.id)
        AND NOT EXISTS(SELECT 1 FROM ik_door_approvals a WHERE a.plan_id=ik_door_plans.id)
        AND NOT EXISTS(SELECT 1 FROM ik_door_apply_failures f WHERE f.plan_id=ik_door_plans.id)`,id,request.options.destination,request.options.ownerPrincipalId),
    ]);
  } catch (error) {
    if (error instanceof DoorError) throw error;
    const blocked = await db.prepare(`SELECT 1 FROM ik_door_plans p WHERE p.id=? AND (p.job_id IS NOT NULL
      OR EXISTS(SELECT 1 FROM ik_jobs j WHERE j.destination=? AND j.principal_id=? AND j.operation_key='door:'||p.id)
      OR EXISTS(SELECT 1 FROM ik_door_approvals a WHERE a.plan_id=p.id)
      OR EXISTS(SELECT 1 FROM ik_door_apply_failures f WHERE f.plan_id=p.id))`).bind(id,request.options.destination,request.options.ownerPrincipalId).first();
    if (blocked) throw new DoorError('plan_cancel_refused',409);
    throw error;
  }
  return {planId:id,state:'cancelled'};
}
export async function undo(request: DoorRequest, input: Record<string,unknown>) {
  const id = text(input.planId,'plan_id');
  const candidate = await request.options.database.prepare('SELECT * FROM ik_door_plans WHERE id=? AND installation_id=? AND namespace=?').bind(id,request.access.installationId,request.access.namespace).first<DoorPlanRow>();
  if (!candidate) throw new DoorError('plan_not_found',404);
  const row = await associated(request,candidate);
  if (!row.job_id) {
    // Cancel an interrupted private preparation, which has no kit effects.
    await transact(request.options.database,request.authority,[
      assertion(sql('NOT EXISTS(SELECT 1 FROM ik_jobs WHERE destination=? AND principal_id=? AND operation_key=?)',request.options.destination,request.options.ownerPrincipalId,'door:'+id)),
      sql('UPDATE ik_door_namespaces SET pending_id=NULL WHERE installation_id=? AND namespace=? AND pending_id=?',request.access.installationId,request.access.namespace,id),
      // A large job's creation staged in part is private custody, never a job: it goes too.
      sql('DELETE FROM ik_d1_staging WHERE destination=? AND principal_id=? AND operation_key=?',request.options.destination,request.options.ownerPrincipalId,'door:'+id),
      sql('DELETE FROM ik_door_plan_chunks WHERE plan_id=?',id),sql('DELETE FROM ik_door_approvals WHERE plan_id=?',id),sql('DELETE FROM ik_door_plans WHERE id=? AND job_id IS NULL',id),
    ]);
    return {planId:id,state:'cancelled'};
  }
  const context = await jobContext(request,{...row,job_id:row.job_id}), job = await readD1ImportJob(row.job_id,context);
  const undoContext = request.options.indexedLineage && ['completed','undoing'].includes(job.state)
    ? await indexedUndoContext(request,row,context) : context;
  const result = await (['completed','undoing','undone'].includes(job.state)?undoD1Import(job.id,undoContext):rollbackD1Import(job.id,context)).catch(error=>{throw undoRefusal(error) ?? error;});
  await lineage(request);
  return {planId:id,job:result};
}
async function indexedUndoContext(request:DoorRequest,row:DoorPlanRow,context:Awaited<ReturnType<typeof jobContext>>) {
  const head=await indexedUndoGuard(request,row);
  return {...context,authorization:{...context.authorization,predicate(...args:Parameters<typeof context.authorization.predicate>) {
    const admitted=context.authorization.predicate(...args);
    return sql(`(${admitted.sql}) AND (${head.sql})`,...admitted.params??[],...head.params!);
  }}};
}
/** The kit's undo refusals an owner can act on, by name, never a bare conflict. */
const undoRefusals: Record<string,[string,string]> = {
  IMPORT_SUPERSEDED: ['import_superseded','A newer import of this source still holds records this import wrote. Undo the newer import first.'],
  NATIVE_EDIT_CONFLICT: ['native_edit_conflict','Records this import wrote were changed in the seed since, and its undo is strict, so nothing more was undone.'],
};
function undoRefusal(error: unknown): DoorError | undefined {
  const known = error instanceof Error && !(error instanceof DoorError) && Object.hasOwn(undoRefusals,error.message) ? undoRefusals[error.message] : undefined;
  return known && new DoorError(known[0],409,{reason:known[1]});
}
