import type { Trust } from '../../modules/agent-door/index.ts';
import type { Bindings } from '../../auth/bindings';

/** The Business this deployment is linked to, or null for an installation on its own. */
export function agentTrust(env:Bindings):Trust|null {
 const issuer=env.RER_OWNER_CLAIM_ISSUER,installationId=env.RER_OWNER_CLAIM_INSTALLATION_ID,
  appOrigin=env.RER_OWNER_CLAIM_APP_ORIGIN,keys=env.RER_OWNER_CLAIM_PUBLIC_KEYS;
 if(![issuer,installationId,appOrigin,keys].some(Boolean))return null;
 if(!issuer||!installationId||!appOrigin||!keys||appOrigin!==env.AUTH_ORIGIN)throw new Error('Incomplete agent door trust configuration');
 return {issuer,installationId,appOrigin,publicKeys:JSON.parse(keys)};
}

/** The same link for sign-in. A half-written one closes the agent door loudly; people still get in as before. */
export function signInTrust(env:Bindings):Trust|null {
 try { return agentTrust(env); } catch { return null; }
}
