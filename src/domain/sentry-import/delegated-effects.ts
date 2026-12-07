import { planDigest, policyClasses } from '../../modules/agent-door/effects.mjs';
import { receiverAdoption } from '../../modules/agent-door/receiver-qualification.ts';
import type { ClassAndFacts, PolicyState, Runtime } from '../../modules/agent-door/types';
import type { DoorAction } from '../../modules/import-kit/src/door/protocol';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity';

export const importScope = 'spool:import';

export type EffectPrincipal = {
 business:string; installation:string; actor:string; consent:string; client:string; sponsor:string; scopes:string[];
 seq:number; policyDigest:string; deployment:{id:string;epoch:number}; predecessor?:string;
};
export type ImportOperation = {
 operation:'import-apply'|'import-undo'; import:Record<string,unknown>;
 effects:Record<string,unknown>[]; evidence:Record<string,unknown>;
};

export function historySurface(action:DoorAction) {
 const mode=action==='apply'||action==='undo'?action:action==='status'||action==='reconcile'?'read':'stage';
 return 'spool.import.'+mode+'.sentry-history';
}

export const historySurfaces=(['status','plan','apply','undo'] as const).map(historySurface);

/** Apply and Undo each authorize an incumbent read before their own-tool write. */
export function requiredImportClasses(action:DoorAction):ClassAndFacts['class'][] {
 return action==='apply'||action==='undo' ? ['incumbent-read','own-tool-work'] : ['own-tool-work'];
}

/** A v1 or archive credential keeps its own authority. Only the current
 * signed offer can supply the additional local deployment and effect fences. */
export async function signedImportEnrollment(options:Runtime['options'],state:PolicyState,nativeOwner:string,
 surface:string,required:readonly ClassAndFacts['class'][]) {
 const {business,effectAdoption:adoption}=state, installation=options.trust?.installationId;
 const epoch=adoption?.binding_epoch;
 if (!business || !installation || !adoption || !epoch || !adoption.bindings?.length || !adoption.surfaces.includes(surface)) return null;
 const row=await options.db.prepare(`SELECT id,statement_json FROM agent_door_receiver_qualifications
  WHERE business_id=? AND installation_id=? AND seed=? AND scope=? AND withdrawn_at IS NULL
   AND id IN (SELECT value FROM json_each(?))`)
  .bind(business,installation,options.policySeed??options.seed,importScope,JSON.stringify(adoption.bindings))
  .first<{id:string;statement_json:string}>();
 if (!row) return null;
 const current=await receiverAdoption(options,business,installation,[],{epoch,bindings:[row.id]},nativeOwner);
 if (!current.surfaces.includes(surface)) return null;
 const statement=JSON.parse(row.statement_json) as {effects:Array<{surface:string;classes:ClassAndFacts['class'][]}>};
 const classes=statement.effects.find(effect=>effect.surface===surface)?.classes;
 if (!classes || classes.some(cls=>cls!=='own-tool-work' && cls!=='incumbent-read') ||
     required.some(cls=>!classes.includes(cls))) return null;
 return {id:row.id,epoch,classes,guard:{
  sql:`(${current.guard.sql}) AND EXISTS(SELECT 1 FROM agent_door_state s
   JOIN json_each(s.envelope,'$.effect_adoption.bindings') b WHERE s.id=1
   AND json_extract(s.envelope,'$.business')=? AND json_extract(s.envelope,'$.sub')=?
   AND json_extract(s.envelope,'$.effect_adoption.binding_epoch')=? AND b.value=?)`,
  values:[...current.guard.values,business,installation,epoch,row.id],
 }};
}

export async function projectImport(principal:EffectPrincipal, action:DoorAction, namespace:string,
 native:ClassAndFacts[], operation?:ImportOperation|'source-read') {
 const read=operation==='source-read';
 if ((!read && (action==='apply'||action==='undo') && typeof operation!=='object') || action==='cancel') {
  throw new DoorError('effect_evidence_unavailable',409);
 }
 const {business,installation,actor,seq,policyDigest}=principal;
 const plan={
  business,installation,actor,seq,policyDigest,namespace,
  grant:sha256(canonicalJson([principal.sponsor,principal.client,principal.consent,principal.scopes,principal.deployment,
   principal.predecessor??null])),
  surface:read?'incumbent':'business-tool', surfaceId:historySurface(action),action,
  complete:true, native, operation:'ordinary', effects:[{kind:read?'source-read':'internal'}],
  ...(typeof operation==='object'?operation:{}),
 };
 const fingerprint=await planDigest(plan);
 try {
  const classes=await policyClasses({...principal,catalogue:'rer-agent-classes/2',stopped:false,fingerprint},plan);
  return {classes:classes as ClassAndFacts[],receipt:{fingerprint,document_sha256:policyDigest,seq,native}};
 } catch {throw new DoorError('effect_evidence_unavailable',409);}
}

// This receipt is reproducible from the signed admission and immutable reviewed
// snapshot on both Apply and Undo. Jobs begun before the new receiver do not
// carry consent or deployment evidence and cannot reuse this approval.
export function effectApproval(principal:EffectPrincipal, namespace:string, id:string, fingerprint:string, source:string) {
 return 'business-history:'+sha256(canonicalJson([principal.business,principal.installation,principal.actor,
  principal.consent,principal.client,principal.sponsor,principal.scopes,principal.policyDigest,
  principal.deployment,principal.predecessor??null,namespace,id,fingerprint,source]));
}
