import type { ManagedBindings } from '../../editor/bindings';
import type { DoorRequest } from '../../modules/import-kit/src/door/types';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import type { D1Sql } from '../../modules/import-kit/src/d1/types';
import { authorized, loadSnapshot, planRow, sql } from '../../modules/import-kit/src/door/store';
import { classifyPlanEffects } from './plan-policy-effects';
import { retainedSourceGuard } from './retained-source';
import { delegatedRecovery } from './delegated-recovery';
import { historyClosure } from './history-closure';
import { effectApproval, type EffectPrincipal } from './delegated-effects';
import type { Authorize } from './delegated-policy';

export function together(...guards:D1Sql[]):D1Sql {
 return {sql:guards.map(guard=>'('+guard.sql+')').join(' AND '),params:guards.flatMap(guard=>guard.params??[])};
}

export async function reviewedHistory(request:DoorRequest,input:Record<string,unknown>,env:ManagedBindings,
 principal:EffectPrincipal,authorize:Authorize,sourceReadFence:D1Sql,sourceObserved:()=>void):Promise<DoorRequest> {
 // The request already fences the authorized incumbent read in each native write.
 // Require the separate action decision to bind the identical live authority. A
 // changed predicate or binding requires the whole read and decision again.
 function requireSameAuthority(writeFence:D1Sql) {
  const before=sourceReadFence.params??[], after=writeFence.params??[];
  if (writeFence.sql!==sourceReadFence.sql || before.length!==after.length || before.some((v,i)=>v!==after[i])) {
   throw new DoorError('import_authority_changed',409);
  }
 }
 const action=request.access.action;
 if (action!=='apply' && action!=='undo') throw new DoorError('unsupported_import_effect',409);
 if (typeof input.planId!=='string' || (action==='apply' && typeof input.reviewedFingerprint!=='string')) {
  throw new DoorError('invalid_input',400);
 }
 await authorized(request);
 const row=await planRow(request,input.planId);
 if (action==='apply' && input.reviewedFingerprint!==row.fingerprint) throw new DoorError('review_fingerprint_mismatch');
 const snapshot=await loadSnapshot(request,row);
 const db=request.options.database;
 const prior=await db.prepare('SELECT approval_id,approved_at,fingerprint,owner FROM ik_door_approvals WHERE plan_id=?')
  .bind(row.id).first<{approval_id:string;approved_at:string;fingerprint:string;owner:string}>();
 if (prior && (prior.fingerprint!==row.fingerprint || prior.owner!==request.access.email)) {
  throw new DoorError('approval_mismatch',409);
 }
 // The old v1 approval formats kept the actor and plan (and sometimes the
 // classified destination), but no grant consent or deployment generation.
 // Avoid consulting Sentry or replacing the approval on such a historical job.
 if (principal.predecessor && prior && /^(business-agent|business-effects):/.test(prior.approval_id)) {
  throw new DoorError('original_grant_custody_unavailable',409);
 }
 const nativeUndo=[{class:'destructive',facts:{measure:1}}] as const;
 // Resolve the old v1 policy before the safety read. After observing Sentry,
 // the actual commit decision will evaluate this freshly under both policies.
 if (principal.predecessor) {
  const legacy=action==='apply' ? (await classifyPlanEffects(db,snapshot)).classes : [...nativeUndo];
  await authorize(legacy,'legacy-preflight');
 }
 const retained=await retainedSourceGuard(request,row,snapshot,env,principal);
 sourceObserved();
 const custody=effectApproval(principal,row.namespace,row.id,row.fingerprint,retained.binding);
 const immutable=sql(`EXISTS(SELECT 1 FROM ik_door_plans WHERE id=? AND installation_id=? AND namespace=? AND complete=1
  AND fingerprint=? AND snapshot_hash=? AND EXISTS(SELECT 1 FROM ik_door_plan_chunks WHERE plan_id=?))`,
  row.id,row.installation_id,row.namespace,row.fingerprint,row.snapshot_hash,row.id);
 const closure=await historyClosure(request,row,snapshot,action);
 const authority=together(request.authority,immutable,retained.guard,closure);
 const reviewed={plan:row.id,namespace:row.namespace,reviewedFingerprint:row.fingerprint,originals:'verified'};
 const evidence={source:retained.binding,snapshot:row.snapshot_hash};
 if (action==='apply') {
  const destination=await classifyPlanEffects(db,snapshot);
  const approvalRecordId=custody+':'+destination.binding;
  if (prior && prior.approval_id!==approvalRecordId) throw new DoorError('approval_mismatch',409);
  const policy=await authorize(destination.classes,{operation:'import-apply',import:reviewed,
   effects:[{kind:'internal'}],evidence:{...evidence,destination:destination.binding}});
  requireSameAuthority(policy);
  return {...request,authority:together(authority,destination.guard),
   access:{...request.access,fingerprint:row.fingerprint,approvalRecordId,approvedAt:prior?.approved_at??new Date().toISOString()}};
 }
 if (!prior || !prior.approval_id.startsWith(custody+':') || !/^[0-9a-f]{64}$/.test(prior.approval_id.slice(custody.length+1))) {
  throw new DoorError('approval_mismatch',409);
 }
 const job=await db.prepare(`SELECT j.id,j.state FROM ik_jobs j WHERE j.operation_key='door:'||? AND j.destination=?
  AND j.principal_id=? AND j.fingerprint=?`).bind(row.id,request.options.destination,request.options.ownerPrincipalId,row.fingerprint)
  .first<{id:string;state:string}>();
 if (!job || (row.job_id && row.job_id!==job.id)) throw new DoorError('job_binding_mismatch',409);
 // An interrupted apply can have no indexed, committed head. Its native
 // rollback remains held until the same evidence can be made for every row.
 if (!['completed','undoing','undone'].includes(job.state)) throw new DoorError('recovery_evidence_unavailable',409);
 const custodyFence=sql(`EXISTS(SELECT 1 FROM ik_door_approvals WHERE plan_id=? AND approval_id=? AND approved_at=?
  AND fingerprint=? AND owner=?)`,row.id,prior.approval_id,prior.approved_at,row.fingerprint,request.access.email);
 const selected=together(authority,custodyFence);
 const guard=await delegatedRecovery({...request,authority:selected},row.id,'separate');
 const lineage=await db.prepare('SELECT head_id,pending_id FROM ik_door_namespaces WHERE installation_id=? AND namespace=?')
  .bind(row.installation_id,row.namespace).first<{head_id:string|null;pending_id:string|null}>();
 if (!lineage || lineage.pending_id || lineage.head_id!==(job.state==='undone'?row.previous_id:row.id)) {
  throw new DoorError('import_superseded',409);
 }
 const head=sql(`EXISTS(SELECT 1 FROM ik_door_namespaces n JOIN ik_jobs j ON j.id=?
  WHERE n.installation_id=? AND n.namespace=? AND n.pending_id IS NULL AND
   ((j.state IN ('completed','undoing') AND n.head_id=?) OR (j.state='undone' AND n.head_id IS ?)))`,
 job.id,row.installation_id,row.namespace,row.id,row.previous_id);
 const policy=await authorize([...nativeUndo],{
  operation:'import-undo',import:{...reviewed,job:job.id,business:principal.business,installation:principal.installation,
   actor:principal.actor,head:'current',dependencies:'clear',writes:'unchanged'},
  effects:[{kind:'internal'},...retained.removals],evidence:{...evidence,approval:prior.approval_id},
 });
 requireSameAuthority(policy);
 return {...request,authority:together(selected,guard,head)};
}
