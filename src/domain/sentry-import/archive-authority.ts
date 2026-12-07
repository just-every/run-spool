import type { ManagedBindings } from '../../editor/bindings';
import { CATALOGUE_V2 } from '../../modules/agent-door/policy/catalogue.ts';
import { policyState } from '../../modules/agent-door/policy-store';
import type { D1Sql } from '../../modules/import-kit/src/d1/types';
import { spoolAgentOptions } from '../agent-door/index.server';
import { historySurface, signedImportEnrollment } from './delegated-effects';
import { readAccount } from './retained-sentry';

export const noEffectHead='NOT EXISTS(SELECT 1 FROM agent_door_effect_head WHERE id=1)';

/** Base verifies the separate, single-use archive or restore-check grant.
 * A /2 receiver also fences the pairing, adopted staging surface and source
 * namespace for every read/write performed with that grant. */
export async function archiveAccess(env:ManagedBindings,installation:string):Promise<{guard:D1Sql;namespace?:string}> {
 const legacy={guard:{sql:noEffectHead}};
 if (!await env.DB.prepare('SELECT 1 FROM agent_door_effect_head WHERE id=1').first()) return legacy;
 const options=spoolAgentOptions(env);
 const state=await policyState({options,tools:options.tools,now:Date.now}), adoption=state.effectAdoption;
 const stage=historySurface('plan');
 if (state.document?.catalogue!==CATALOGUE_V2 || !state.business || state.localPaused || state.paused ||
     !state.expires || state.expires<=Date.now() || !adoption?.surfaces.includes(stage) || !adoption.bindings?.length ||
     !adoption.binding_epoch || options.trust?.installationId!==installation) return legacy;
 const native=await options.effectAuthority?.(state.business,installation);
 const owner=native && await options.people.sponsor({sub:native.owner});
 if (!owner?.active || owner.role!=='owner' || !native || native.owner!==adoption.owner) return legacy;
 const current=await signedImportEnrollment(options,state,native.receiverOwnerId??owner.id,stage,['own-tool-work']);
 if (!current) return legacy;
 const envelope=await env.DB.prepare('SELECT envelope FROM agent_door_state WHERE id=1').first<string>('envelope');
 if (!envelope) return legacy;
 let account;
 try { account=readAccount(env,{business:state.business,installation}); } catch { return legacy; }
 return {namespace:'sentry-org:'+account.organization,guard:{
  sql:`(${native.guard.sql}) AND (${current.guard.sql}) AND EXISTS(SELECT 1 FROM agent_door_effect_head h
   JOIN agent_door_state a ON a.id=h.id WHERE h.id=1 AND h.business=? AND h.installation=?
    AND h.seq=? AND h.revision=? AND h.iat=? AND json_extract(h.authority,'$.document_sha256')=?
    AND a.envelope=? AND a.local_paused=0 AND json_extract(a.envelope,'$.paused')=0
    AND json_extract(a.envelope,'$.exp')>unixepoch()
    AND json_extract(a.envelope,'$.effect_adoption.binding_epoch')=?
    AND EXISTS(SELECT 1 FROM json_each(a.envelope,'$.effect_adoption.bindings') WHERE value=?))
    AND EXISTS(SELECT 1 FROM oa_bootstrap b JOIN oa_operators o ON o.id=b.claim_id
     WHERE b.singleton=1 AND o.id=? AND o.email=? AND o.role='owner' AND o.status='active')`,
  params:[...native.guard.values,...current.guard.values,state.business,installation,state.seq,state.revision,state.iat,
   adoption.document_sha256,envelope,current.epoch,current.id,owner.id,owner.email],
 }};
}
