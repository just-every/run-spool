import branding from '../../branding.json' with { type: 'json' };
import { sentryFieldAccounting, sourceLeaves } from './source.ts';
import { rollbarComparison } from '../rollbar-import/comparison.ts';
import type { DoorPlanRow, DoorRequest, DoorSnapshot } from '../../modules/import-kit/src/door/types.ts';
import type { PersistedImport, TargetRow } from '../../modules/import-kit/src/types.ts';
import { DoorError } from '../../modules/import-kit/src/door/protocol.ts';
import { authorized, erasedSince, loadSnapshot, planRow } from '../../modules/import-kit/src/door/store.ts';
import { readD1PersistedImport, readD1SelectedImport } from '../../modules/import-kit/src/d1/index.ts';
import { historicalTargets } from '../../modules/import-kit/src/door/record-reads.ts';
import { recordKey } from '../../modules/import-kit/src/door/record-writes.ts';
import { attachmentHash, canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity.ts';
import { bugsnagReport } from '../bugsnag-import/report';
import { recordLabel, snapshotOrganization } from './read-labels';
import { importedRuleId, importedRuleStates } from './alert-approval';
import { localImportDestination, missingImportDestination } from '../alerts/import-state';
import { destinationKey, sentryRuleKinds, type AlertProposal } from './alert-rules';
import { importReadReasons, rejectionReasonCode, unknownJobTimes } from './read-reasons';
import { changedHere, keptReason, splitKept } from './kept-rows';
import { projectUndoCheck } from './project-undo';
import { sentryNativeFacts } from './targets';

/** Publication fence for these additive reads: the same current owner and
 * destination erasure epoch as the door, without a journal or native write. */
export async function finishOwnerRead(request: DoorRequest) {
 if (await erasedSince(request)) throw new DoorError('erased_during_request', 410);
 await authorized(request);
}
function inventoryContext(request:DoorRequest) {
 return {destination:request.options.destination, namespace:request.access.namespace,
  mappingVersion:request.options.mapping.version,
  storage:{database:request.options.database, targets:request.options.targets},
  authorization:{principalId:request.options.ownerPrincipalId, predicate:() => request.authority}};
}

export function readOwnerInventory(request: DoorRequest, jobId?:string) {
 const context=inventoryContext(request);
 return jobId ? readD1SelectedImport(context,{jobId}) : readD1PersistedImport(context);
}
function nativeFacts(rows:TargetRow[]) {
 return {
  projectIds:rows.filter(row=>row.targetKind==='project').map(row=>row.targetId).sort(),
  nativeBytes:rows.reduce((total,row)=>total+Buffer.byteLength(canonicalJson(row.value)),0),
 };
}

type Blocker = {reasonCode:'native_edit_conflict'|'import_superseded'; kind:string; label:string|null; labelReasonCode:string|null};
function blocker(reasonCode:Blocker['reasonCode'], kind:string, sourceIdentity:string, snapshot:DoorSnapshot|null):Blocker {
 const source = snapshot?.plan.entries.find(e => e.identity === sourceIdentity)?.source;
 return {reasonCode, kind, ...(source && snapshot ? recordLabel(source,snapshot) : {label:null,labelReasonCode:snapshot ? 'record_label_unavailable' : 'snapshot_withdrawn'})};
}

/** Exact native comparisons match strict undo. This is a read of what blocks
 * undo now; undo itself still rechecks its own original guards on every step. */
async function undoAvailability(request:DoorRequest, job:{id:string;state:string}|null, snapshot:DoorSnapshot|null, inventory:PersistedImport,
 projectCheck?:Awaited<ReturnType<typeof projectUndoCheck>>) {
 const blockers:Blocker[] = [];
 if (!job || ['undone','rolled_back'].includes(job.state)) return {available:false,blockers};
 const historical = await request.options.database.prepare('SELECT target_kind,source_identity FROM ik_d1_history WHERE job_id=? ORDER BY ordinal,effect_ordinal').bind(job.id).all<{target_kind:string;source_identity:string}>();
 for (const row of historical.results) {
  const entry = snapshot?.plan.entries.find(e => e.identity === row.source_identity);
  blockers.push(blocker('import_superseded',entry?.source.kind ?? row.target_kind,row.source_identity,snapshot));
 }
 const native = new Map(inventory.rows.map(row => [canonicalJson([row.targetKind,row.targetId]),row]));
 const active = inventory.provenance.filter(p=>p.jobId===job.id&&!p.reversed);
 const projectEdits = new Set(job.state==='completed' && active.some(p=>p.targetKind==='project'&&p.before===null)
  ? await (projectCheck ?? await projectUndoCheck(request.options.database,job.id)).blocked() : []);
 for (const p of active) {
  const current = native.get(canonicalJson([p.targetKind,p.targetId]));
  if (!current || p.targetKind==='project'&&projectEdits.has(p.targetId) ||
    current.revision !== p.appliedRevision || sha256(canonicalJson(current.value)) !== p.valueHash || attachmentHash(current.attachment) !== p.attachmentHash) {
   blockers.push(blocker('native_edit_conflict',p.sourceKind,p.sourceIdentity,snapshot));
  }
 }
 return {available:blockers.length === 0,blockers};
}

/** Check the whole completed job before strict undo changes its checkpoint.
 * The returned guard also excludes a roster sign-in that wins the race
 * between this read and the first transaction marking the job undoing. */
export async function undoPreflight(request:DoorRequest,planId:string) {
 await authorized(request);
 const db=request.options.database,row=await planRow(request,planId);
 const job=row.job_id?await db.prepare('SELECT id,state FROM ik_jobs WHERE id=?').bind(row.job_id).first<{id:string;state:string}>():null;
 if (job?.state!=='completed') return null;
 const project=await projectUndoCheck(db,job.id);
 return completedUndoGuard(request,row,job,project,project.guard);
}

export async function completedUndoGuard(request:DoorRequest,row:DoorPlanRow,job:{id:string;state:string},
 projectCheck:Awaited<ReturnType<typeof projectUndoCheck>>, projectFence:DoorRequest['authority']) {
 let snapshot:DoorSnapshot|null;
 try { snapshot=await loadSnapshot(request,row); }
 catch(error) {
  if (!(error instanceof DoorError&&error.code==='snapshot_withdrawn'))throw error;
  snapshot=null;
 }
 const {blockers}=await undoAvailability(request,job,snapshot,await readOwnerInventory(request,job.id),projectCheck);
 if (blockers.length) throw new DoorError(blockers[0].reasonCode,409);
 await finishOwnerRead(request);
 return {sql:`(${projectFence.sql}) AND NOT EXISTS(SELECT 1 FROM ik_jobs j JOIN ik_provenance v ON v.job_id=j.id
  JOIN spool_import_proposals p ON p.id=v.target_id AND p.kind='member'
  JOIN spool_members m ON m.id=p.id
  WHERE j.id=? AND j.state='completed' AND v.target_kind='import-proposal' AND v.reversed=0
   AND json_extract(p.payload,'$.directory.state')='active' AND m.version<>1)`,params:[...projectFence.params!,job.id]};
}

/** Read the immutable reviewed snapshot with Base's custody checks; never
 * reconstruct erased labels or counts from a different copy of the export. */
export async function readOwnerPlan(request:DoorRequest, planId:string, inventory?:PersistedImport, witnessed?:Readonly<DoorSnapshot>, reportPage=false) {
 await authorized(request);
 const row = await planRow(request,planId), db = request.options.database;
 let snapshot:DoorSnapshot|null;
 try { snapshot = witnessed?.id===row.id && witnessed.plan.fingerprint===row.fingerprint ? witnessed : await loadSnapshot(request,row); }
 catch (error) {
  if (!(error instanceof DoorError && error.code === 'snapshot_withdrawn')) throw error;
  snapshot = null;
 }
 const job = row.job_id ? await db.prepare('SELECT id,state,total,checkpoint FROM ik_jobs WHERE id=?').bind(row.job_id).first<{id:string;state:string;total:number;checkpoint:number}>() : null;
 let live = inventory ?? {rows:[],provenance:[]};
 // Indexed Sentry reads use this part's own records and the job's custody.
 // Reconcile still verifies the entire lineage through its report pages.
 if (job && !inventory) {
  if (snapshot && request.options.indexedLineage) {
   const records=new Set(snapshot.plan.entries.map(e=>recordKey(e.source)));
   const targets=snapshot.records.filter(r=>records.has(recordKey(r))).flatMap(r=>r.targets);
   const owned=await readOwnerInventory(request,job.id);
   const ownedKeys=new Set(owned.rows.map(row=>canonicalJson([row.targetKind,row.targetId])));
   const retained=targets.filter(target=>!ownedKeys.has(canonicalJson([target.kind,target.id])));
   const listed=await request.options.targets.listSelected!(db,request.options.destination,retained);
   live={rows:[...owned.rows,...listed.rows],provenance:owned.provenance};
  } else live=snapshot ? await readOwnerInventory(request) : await readOwnerInventory(request,job.id);
 }
 let lineage: ReturnType<typeof nativeFacts>|undefined;
 if (job && snapshot && request.options.indexedLineage && !reportPage) {
  const targets=await historicalTargets(request,snapshot);
  if (inventory) {
   const represented=new Set(targets.map(target=>canonicalJson([target.kind,target.id])));
   lineage=nativeFacts(inventory.rows.filter(row=>represented.has(canonicalJson([row.targetKind,row.targetId]))));
  } else lineage=await sentryNativeFacts(db,targets);
 }
 const representedProjects = new Set(snapshot?.records.flatMap(r => r.targets.filter(t => t.kind === 'project').map(t => t.id)) ?? []);
 const projectIds = lineage?.projectIds ?? (snapshot ? live.rows.filter(r => r.targetKind === 'project' && representedProjects.has(r.targetId)).map(r => r.targetId).sort() : null);
 const organization = snapshot ? snapshotOrganization(snapshot) : null;
 const review = snapshot && splitKept(snapshot.plan.entries.filter(e => e.rejection).map(entry => ({kind:entry.source.kind,sourceId:entry.source.sourceId,
  reason:entry.rejection!, reasonCode:rejectionReasonCode(entry.rejection!), ...recordLabel(entry.source,snapshot!)})),snapshot.plan.counts);
 const comparison=snapshot?rollbarComparison(snapshot,live):undefined;
 const sentry=snapshot?await sentryAccounting(db,snapshot,live,job):undefined;
 if(sentry&&lineage)sentry.nativeBytes=lineage.nativeBytes;
 const undo=await undoAvailability(request,job,snapshot,live);
 if (request.options.indexedLineage && job && ['completed','undoing'].includes(job.state)) {
  const head=await request.options.database.prepare(`SELECT 1 FROM ik_door_namespaces n
   JOIN ik_door_plans p ON p.id=n.head_id WHERE n.installation_id=? AND n.namespace=? AND p.job_id=? AND n.pending_id IS NULL`)
   .bind(request.access.installationId,request.access.namespace,job.id).first();
  if (!head && undo.available) {
   undo.available=false;
   undo.blockers.push({reasonCode:'import_superseded',kind:'import',label:null,labelReasonCode:null});
  }
 }
 const details = {...(sentry?{sentry}:{}),...(comparison?{comparison}:{}),...snapshot?{bugsnag:bugsnagReport(snapshot)}:{},organization, organizationReasonCode:organization === null ? (snapshot ? 'organization_unavailable' : 'snapshot_withdrawn') : null,
  projectIds, projectIdsReasonCode:snapshot ? null : 'snapshot_withdrawn',
  counts:review?.counts ?? null, countsReasonCode:snapshot ? null : 'snapshot_withdrawn',
  rejected:review?.rejected ?? null, kept:review?.kept ?? null, rejectedReasonCode:snapshot ? null : 'snapshot_withdrawn',
  undo,
  ...unknownJobTimes()};
 await finishOwnerRead(request);
 return details;
}

/** Enrich only owner-facing responses. Business grants retain their existing
 * transport. No mapping, fingerprint, job or journal is changed here. */
export async function ownerReadResponse(request:DoorRequest,response:Response,action:string,reportRows?:TargetRow[],continuation=false,witnessed?:Readonly<DoorSnapshot>) {
 if (!response.ok || !['plan','status','reconcile','apply','undo'].includes(action)) return response;
 const body = await response.json() as Record<string,any>;
 if (action==='plan' && Array.isArray(body.gone)) return Response.json(body,{headers:response.headers});
 const pageFacts=reportRows && nativeFacts(reportRows);
 if (continuation && pageFacts) {
  await finishOwnerRead(request);
  return Response.json({...body,...pageFacts},{headers:response.headers});
 }
 if (body.job) body.job = {...body.job,...unknownJobTimes()};
 if (['plan','status','reconcile'].includes(action) && typeof body.planId === 'string') {
  const details = await readOwnerPlan(request,body.planId,undefined,witnessed,!!pageFacts);
  // Preserve every original field, including reconcile's native by-kind counts.
  const {counts,rejected,kept,...facts} = details;
  Object.assign(body,facts,{recordCounts:counts,recordCountsReasonCode:details.countsReasonCode});
  if (pageFacts) {
   body.projectIds=pageFacts.projectIds;
   if (body.sentry) body.sentry.nativeBytes=pageFacts.nativeBytes;
  }
  if (action === 'plan' && counts) Object.assign(body,{rejected,kept,counts:{...body.counts,rejected:counts.rejected,kept:counts.kept}});
 }
 body.reasonLabels = importReadReasons;
 await finishOwnerRead(request);
 return Response.json(body,{status:response.status,headers:response.headers});
}

/** Value-free loss ledger, derived from the immutable plan rather than a caller's claimed totals. */
async function sentryAccounting(db:DoorRequest['options']['database'], snapshot:DoorSnapshot, live:PersistedImport, job:{id:string;state:string}|null) {
 const manifest=snapshot.plan.entries.find(entry=>entry.source.kind==='manifest');
 const meta=manifest?.source.payload as any;
 if(!meta?.organization?.slug||meta.vendor)return undefined;
 const records=snapshot.plan.source.records,entries=snapshot.plan.entries;
 const collections=[...new Set(records.filter(r=>r.kind!=='manifest').map(r=>r.kind))].map(kind=>{
  const source=records.filter(r=>r.kind===kind),unique=entries.filter(e=>e.source.kind===kind);
  return {kind,records:source.length,unique:unique.length,duplicates:source.length-unique.length,
   payloadBytes:source.reduce((n,r)=>n+new TextEncoder().encode(JSON.stringify((r.payload as any).data)).length,0),
   mapped:unique.filter(e=>e.effects.length).length,rejected:unique.filter(e=>e.rejection&&!changedHere(e.rejection)).length,
   kept:unique.filter(e=>changedHere(e.rejection)).length};
 });
 const alertEntries=entries.filter(entry=>sentryRuleKinds.includes(entry.source.kind));
 const proposals=alertEntries.flatMap(entry=>entry.effects.flatMap(effect=>{
  const native=(effect.value as any).native;
  return effect.targetKind==='import-proposal'&&native.kind==='alert'
   ? [{sourceId:entry.source.sourceId,id:native.id as string,project:native.project as string,data:JSON.parse(native.payload) as AlertProposal}] : [];
 }));
 const namesSeen=new Set(proposals.map(proposal=>proposal.id));
 const owned=new Set(live.provenance.filter(p=>p.jobId===job?.id&&!p.reversed&&p.targetKind==='import-proposal').map(p=>p.targetId));
 const applied=new Set(live.rows.filter(row=>row.targetKind==='import-proposal'&&namesSeen.has(row.targetId)).map(row=>row.targetId));
 const nativeRules=await importedRuleStates(db,[...applied]);
 const losses=proposals.flatMap(proposal=>proposal.data.omissions);
 const linkedMonitors=new Set(proposals.flatMap(proposal=>proposal.data.monitorLocation?[proposal.data.monitorLocation]:[]));
 const accounting=(entry:typeof entries[number])=>{
  const payload=entry.source.payload as any;
  const fields=sentryFieldAccounting(entry.source.kind,payload.data,entry.rejection,payload.mapping);
  if(changedHere(entry.rejection))return fields.map(field=>field.disposition==='rejected'?{...field,disposition:'kept' as const,reason:importReadReasons[keptReason(entry.source.kind)]}:field);
  if(entry.source.kind==='issues'&&payload.viewerMemberId&&typeof payload.data.isSubscribed==='boolean'&&entry.effects.length){
   return fields.map(field=>field.disposition!=='redacted'&&['/isSubscribed','/subscriptionDetails/disabled'].includes(field.path)?{...field,disposition:'transformed' as const,reason:'Viewer-specific preference. Effective only for a matching active source member and signed-in Spool operator; local choices take precedence.'}:field);
  }
  if(!sentryRuleKinds.includes(entry.source.kind)||entry.rejection)return fields;
  const location=entry.source.location.pointer??'';
  const projected=proposals.find(proposal=>proposal.data.location===location || proposal.data.monitorLocation===location)?.data;
  const represented=projected?.settings;
  const settingFields: Record<string,RegExp> = {
   rules:/^\/(environment|frequency|actionMatch|filterMatch)$|^\/(conditions|filters)\/\d+\/(id|interval|value|key|match|level)$/,
   metric_alerts:/^\/(aggregate|dataset|eventTypes|environment|query|timeWindow|thresholdType|resolveThreshold)(\/|$)|^\/triggers\/\d+\/(label|alertThreshold)$/,
   workflows:/^\/detectorIds\/\d+$|^\/triggers\/conditions\/\d+\/(type|comparison|conditionResult)$/,
   detectors:/^\/dataSources\/0\/queryObj\/snubaQuery\/(aggregate|dataset|eventTypes|environment|query|timeWindow)(\/|$)|^\/conditionGroup\/conditions\/0\/(type|comparison|conditionResult)(\/|$)/,
  };
  return fields.map(field=>{
   if(field.disposition==='redacted')return field;
   const path=location+field.path, blocker=losses.find(item=>path===item.path||path.startsWith(item.path+'/'));
   if(blocker)return {...field,reason:blocker.reason};
   if(projected&&/^\/(id|name|owner|ownerActor|dateCreated|dateModified|lastTriggered|lastTriggeredAt|lastIncident)(\/|$)/.test(field.path))return {...field,disposition:'mapped' as const,reason:'Retained in the private source definition and linked by the rule proposal.'};
   if(represented&&settingFields[entry.source.kind].test(field.path))return {...field,disposition:'transformed' as const,reason:'Converted to the proposed native rule settings.'};
   if(projected?.destinations.some(destination=>path.startsWith(destination.path+'/')&&/\/(type|id|targetType|targetIdentifier|target_type|target_identifier|fallthroughType|fallthrough_type)$/.test(path)))return {...field,disposition:'transformed' as const,reason:'Linked to a destination for approval review.'};
   return field;
  });
 };
 const accounted=new Map(entries.map(entry=>[entry.identity,accounting(entry)]));
 const fields=entries.filter(e=>e.source.kind!=='manifest').flatMap(entry=>{
  return accounted.get(entry.identity)!.map(field=>({kind:entry.source.kind,sourceId:entry.source.sourceId,location:entry.source.location.pointer??null,...field}));
 });
 const arrays=entries.filter(e=>e.source.kind!=='manifest').flatMap(entry=>{
  const result:{kind:string;sourceId:string;path:string;elements:number;omitted:number[]}[]=[];
  const local=new Map(accounted.get(entry.identity)!.map(f=>[f.path,f.disposition]));
  const walk=(value:any,path='')=>{
   if(Array.isArray(value))result.push({kind:entry.source.kind,sourceId:entry.source.sourceId,path,elements:value.length,
    omitted:value.flatMap((child:any,i:number)=>sourceLeaves(child,`${path}/${i}`).every(leaf=>['unmapped','rejected','kept'].includes(local.get(leaf.path)??''))?[i]:[])});
   if(value&&typeof value==='object')for(const [key,child] of Object.entries(value))walk(child,`${path}/${key.replace(/~/g,'~0').replace(/\//g,'~1')}`);
  };walk((entry.source.payload as any).data);return result;
 });
 const saved=new Map(snapshot.records.map(record=>[recordKey(record),record.targets]));
 const targetIds=new Set(snapshot.records.flatMap(record=>record.targets.map(target=>canonicalJson([target.kind,target.id]))));
 const native=live.rows.filter(row=>targetIds.has(canonicalJson([row.targetKind,row.targetId])));
 const nativeByKey=new Map(native.map(row=>[canonicalJson([row.targetKind,row.targetId]),row]));
 const kindOrder=['import-proposal','project','release','issue','event'];
 const sourcesByKey=new Map<string,typeof records>();
 for(const source of records){
  const key=recordKey(source),group=sourcesByKey.get(key)??[];
  group.push(source);
  sourcesByKey.set(key,group);
 }
 const loaders=entries.filter(e=>e.source.kind==='keys').map(entry=>{
  const p=entry.source.payload as any,d=p.data;
  return {sourceId:entry.source.sourceId,project:p.project,sourceKeyId:d.id,settings:{isActive:d.isActive??null,rateLimit:d.rateLimit??null,browserSdkVersion:d.browserSdkVersion??null,dynamicSdkLoaderOptions:d.dynamicSdkLoaderOptions??null},replacementScriptTag:null,
   reason:`No key was minted. Create a ${branding.name} ingest key and approve its loader settings before replacing the source script.`};
 });
 const fieldGroups=new Map<string,typeof fields>();
 for(const field of fields){const key=canonicalJson([field.kind,field.sourceId]);const group=fieldGroups.get(key)??[];group.push(field);fieldGroups.set(key,group)}
 const byteLedger=entries.filter(e=>e.source.kind!=='manifest').map(entry=>{
  const source=sourcesByKey.get(recordKey(entry.source))??[];
  const sourceBytes=source.reduce((n,r)=>n+new TextEncoder().encode(JSON.stringify((r.payload as any).data)).length,0);
  const targets=saved.get(recordKey(entry.source))??[];
  const present=targets.flatMap(target=>{
   const row=nativeByKey.get(canonicalJson([target.kind,target.id]));
   return row?[row]:[];
  }).sort((a,b)=>kindOrder.indexOf(a.targetKind)-kindOrder.indexOf(b.targetKind)||(a.targetId<b.targetId?-1:a.targetId>b.targetId?1:0));
  const nativeBytes=present.reduce((n,row)=>n+new TextEncoder().encode(canonicalJson(row.value)).length,0);
  const own=fieldGroups.get(canonicalJson([entry.source.kind,entry.source.sourceId]))??[];
  return {kind:entry.source.kind,sourceId:entry.source.sourceId,sourceBytes,nativeBytes,difference:sourceBytes-nativeBytes,
   duplicates:source.length-1,unmappedFields:own.filter(f=>f.disposition==='unmapped').length,transformedFields:own.filter(f=>f.disposition==='transformed').length,
   targets:present.map(row=>({kind:row.targetKind,id:row.targetId})),
   reason:changedHere(entry.rejection)?importReadReasons[keptReason(entry.source.kind)]:entry.rejection?'Rejected record has no native bytes.':!targets.length?'Unsupported record has no native bytes.':'Native projection includes converted fields, derived identities and source provenance; omitted fields and repeated source rows are counted separately.'};
 });
 const items=proposals.map(proposal=>{
  const {data}=proposal,rule=nativeRules.get(importedRuleId(proposal.id));
  const destinationKinds=[...new Set(data.destinations.map(destination=>destination.kind))];
  const needs=rule?.destination===missingImportDestination?'Needs a destination: '+destinationKinds.join(', '):null;
  const uniqueDestinations=new Set(data.destinations.map(destinationKey));
  const unrepresented=uniqueDestinations.size>1?[...data.omissions,{path:data.location,reason:'Multiple destinations require a native choice'}]:data.omissions;
  const reversed=job?.state==='undone'||job?.state==='rolled_back';
  const state=reversed?'withdrawn':rule?rule.waiting?'waiting':rule.enabled?'active':'disabled'
   :job?.state==='completed'&&applied.has(proposal.id)&&owned.has(proposal.id)?'pending':'proposed';
  return {id:proposal.id,name:data.name,project:proposal.project,location:data.location,state,
   ruleId:reversed?null:rule?.id??null,status:reversed?'Import undone':rule?.waiting??needs??(state==='pending'?'Waiting for your approval':state==='proposed'?'Proposed':rule?.enabled?'Rule created and active':'Rule created disabled'),
   settings:data.settings,destinations:data.destinations.map(d=>({kind:d.kind,path:d.path})),scope:data.monitorLocation??null,
   omissions:unrepresented,local:rule?.destination===localImportDestination};
 });
 const missing=alertEntries.filter(entry=>!proposals.some(proposal=>proposal.sourceId===entry.source.sourceId)
   && !(entry.source.kind==='detectors'&&linkedMonitors.has(entry.source.location.pointer??'')));
 for(const entry of missing){
  const location=entry.source.location.pointer??'',kept=changedHere(entry.rejection);
  items.push({id:entry.identity,name:recordLabel(entry.source,snapshot).label??'Alert rule',project:'',location,state:kept?'kept':entry.rejection?'rejected':'unsupported',ruleId:null,
   status:kept?'Kept as edited here':entry.rejection?'Rule refused':'Rule definition not carried over',settings:null,destinations:[],scope:null,local:false,
   omissions:[{path:location,reason:kept?importReadReasons.kept_as_edited_here:entry.rejection?'Invalid rule definition':'This import contains the original rule definition'}]});
 }
 const pending=items.filter(item=>item.state==='pending').length, created=items.filter(item=>item.ruleId).length;
 const rules={sourceDefinitions:alertEntries.length,notImported:missing.filter(entry=>!changedHere(entry.rejection)).length,pending,created,items};
 return {collections,fields,arrays,loaders,byteLedger,rules,capture:meta.capture??null,
  sourcePayloadBytes:collections.reduce((n,c)=>n+c.payloadBytes,0),
  nativeBytes:native.reduce((n,row)=>n+new TextEncoder().encode(canonicalJson(row.value)).length,0),
  byteReason:'Source payload bytes include duplicates and unsupported fields. Native bytes count present target values and provenance; scrubbing, projection, deduplication and derived identities change their encoding. These totals are not expected to match.'};
}
