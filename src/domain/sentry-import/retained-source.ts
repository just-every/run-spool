import { authorized } from '../../modules/import-kit/src/door/store';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import type { DoorPlanRow, DoorRequest, DoorSnapshot } from '../../modules/import-kit/src/door/types';
import type { D1Sql } from '../../modules/import-kit/src/d1/types';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity';
import { parseJson } from '../../modules/import-kit/src/readers/json';
import type { SourceBundle, SourceRecord, TargetEffect } from '../../modules/import-kit/src/types';
import type { ManagedBindings } from '../../editor/bindings';
import { historicalRule } from './history-rules';
import { organizationMapping } from './mapping';
import { mismatch, retainedCopy, unavailable } from './retained-copy';
import { readAccount, verifySentrySources, type SourcePrincipal } from './retained-sentry';
import { rosterDestination } from './roster-plan';
import { mappingVersion, parseSentryOrganization } from './source';

type Removal = {
 kind:'remove';retention:'replicated';removingResource:string;survivingResource:string;sourceResource:string;
 removingDigest:string;survivingDigest:string;
};

function nativeDigest(effect:TargetEffect) {
 if (!['project','release','issue','event','import-proposal'].includes(effect.targetKind) || effect.attachment) unavailable();
 return sha256(canonicalJson([effect.targetKind,effect.targetId,effect.value]));
}

/** Qualify the history mapping on a current, organization-scoped Sentry read.
 * The retained archive also protects the exact input against a provider change
 * between that read and commit. Unknown effects or destination-derived values
 * which cannot be reconstructed from these inputs hold the operation. */
export async function retainedSourceGuard(request:DoorRequest,row:DoorPlanRow,snapshot:Readonly<DoorSnapshot>,
 env:ManagedBindings,principal:SourcePrincipal) {
 const account=readAccount(env,principal);
 if (row.installation_id!==request.access.installationId || row.namespace!==request.access.namespace ||
     !['sentry','sentry-org:'+account.organization].includes(row.namespace) ||
     snapshot.id!==row.id || snapshot.namespace!==row.namespace || snapshot.bundleSha256!==row.bundle_sha256 ||
     snapshot.plan.fingerprint!==row.fingerprint || snapshot.plan.mappingVersion!==mappingVersion ||
     snapshot.plan.destination!=='spool-owner' || snapshot.plan.erasure || snapshot.plan.source.intake ||
     snapshot.plan.source.artifacts.length!==1 || snapshot.plan.source.artifacts[0].sha256!==row.bundle_sha256) unavailable();
 const archive=await retainedCopy(request,row);
 let bundle, parsed;
 try {
  bundle=parseJson(new TextDecoder('utf-8',{fatal:true}).decode(archive.bytes),{artifact:'sentry-archive'});
  parsed=parseSentryOrganization(bundle);
 } catch { mismatch(); }
 const urls=await verifySentrySources(parsed,account,env.SPOOL_SENTRY_READ_TOKEN!,()=>authorized(request));
 let directory;
 try { directory=await rosterDestination(request.options.database,request.access.email,parsed); } catch { unavailable(); }
 const records:SourceRecord[]=parsed.map(r=>({
  namespace:snapshot.kitNamespace,kind:r.kind,sourceId:r.sourceId,payload:r.payload,
  payloadHash:'',artifactHash:row.bundle_sha256,location:{artifact:'sentry-archive',pointer:r.pointer},
 }));
 const source:SourceBundle={records,artifacts:[],diagnostics:[]};
 const key=(record:Pick<SourceRecord,'kind'|'sourceId'>)=>JSON.stringify([record.kind,record.sourceId]);
 const witnessed=new Map<string,SourceRecord>();
 const removals:Removal[]=[];
 try {
  const projection=organizationMapping(source,'business:'+sha256(canonicalJson(bundle)),'sentry',undefined,undefined,directory);
  for (const record of records) {
   record.payloadHash=sha256(canonicalJson(record.payload));
   if (witnessed.has(key(record))) unavailable();
   witnessed.set(key(record),record);
  }
  // A changed before-image or an attached native row is checked separately
  // by the job's reversal fence. This verifies the exact prospective effect.
  if (witnessed.size!==snapshot.plan.entries.length || records.length!==snapshot.plan.source.records.length) mismatch();
  for (const entry of snapshot.plan.entries) {
   const id=key(entry.source),record=witnessed.get(id);
   if (!record || entry.source.payloadHash!==record.payloadHash ||
       sha256(canonicalJson(entry.source.payload))!==record.payloadHash || entry.source.artifactHash!==row.bundle_sha256) mismatch();
   if (!entry.effects.length) continue;
   const derived=projection.map(record);
   if (derived.rejection || derived.effects.length!==entry.effects.length) mismatch();
   for (const [index,effect] of entry.effects.entries()) {
    const removingDigest=nativeDigest(effect),survivingDigest=nativeDigest(derived.effects[index]);
    const url=urls.get(id);
    if (!url || removingDigest!==survivingDigest) mismatch();
    const removal:Removal={kind:'remove',retention:'replicated',
     removingResource:canonicalJson(['spool',principal.installation,effect.targetKind,effect.targetId]),
     survivingResource:canonicalJson(['spool-business-archive',principal.installation,archive.id,record.kind,record.sourceId]),
     sourceResource:canonicalJson(['sentry',account.organizationId,url]),
     removingDigest,survivingDigest};
    removals.push(removal);
    const rule=historicalRule(effect);
    if (rule) {
     const removing=sha256(canonicalJson(rule)),surviving=sha256(canonicalJson(historicalRule(derived.effects[index])));
     if (removing!==surviving) mismatch();
     removals.push({...removal,removingResource:canonicalJson(['spool',principal.installation,'alert-rule',rule.id]),
      removingDigest:removing,survivingDigest:surviving});
    }
   }
  }
 } catch (error) {
  if (error instanceof DoorError) throw error;
  mismatch();
 }
 const workspaceGuard=directory?{sql:'EXISTS(SELECT 1 FROM spool_organizations WHERE id=?)',params:[directory.workspace]}:
  {sql:'NOT EXISTS(SELECT 1 FROM spool_organizations)',params:[]};
 const guard:D1Sql={sql:`(${archive.guard.sql}) AND (${workspaceGuard.sql}) AND EXISTS(SELECT 1 FROM ik_door_plans
  WHERE id=? AND installation_id=? AND namespace=? AND complete=1 AND bundle_sha256=? AND fingerprint=? AND snapshot_hash=?)`,
  params:[...archive.guard.params,...workspaceGuard.params,row.id,row.installation_id,row.namespace,row.bundle_sha256,row.fingerprint,row.snapshot_hash]};
 const binding=sha256(canonicalJson(['sentry-retained-history',principal.business,principal.installation,account.region,
  account.organizationId,account.organization,row.namespace,row.id,row.fingerprint,archive.id,row.bundle_sha256,removals]));
 return {guard,binding,removals};
}
