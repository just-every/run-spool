import { ownerClaimStatusResponse, type OwnerClaimStatusOptions } from '../base/owner-claim-status';
import type { ManagedBindings } from '../editor/bindings';
import { ownerClaimConfig } from '../editor/owner-claim-config.server';
import { verifyRerGrant } from '../modules/import-kit/src/door/index.ts';
import { importSwitch } from '../modules/owner-claim/import-switch.mjs';
import { doorKey } from './sentry-import/door-key';

export function rerOwnerClaimStatus(request: Request, env: ManagedBindings): Promise<Response> {
 const options: OwnerClaimStatusOptions = {
  trust: () => env.RER_OWNER_CLAIM_PUBLIC_KEYS ? ownerClaimConfig(env) : null,
  async verify(request, trust, action) {
   const verified = await verifyRerGrant(request, trust, action);
   // A previously unpaired installation keeps its original import-door key.
   const key = options.doorKey = await doorKey(env);
   const {open} = await importSwitch(env.DB,{key,setting:env.RER_IMPORT_DOOR,
    unpaired:{sql:'COALESCE((SELECT enabled FROM ik_door_settings WHERE installation_id=?),0)',params:[key]}});
   options.importDoor = {sql:open.sql,params:open.params??[]};
   return verified;
  },
  db: env.DB,
  doorKey: '',
  deployment: env,
 };
 return ownerClaimStatusResponse(request, options);
}
