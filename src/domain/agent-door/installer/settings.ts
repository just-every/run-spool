import pkg from '../../../../package.json' with {type:'json'};
import type {Bindings} from '../../../auth/bindings';
import {ownerClaimConfig} from '../../../editor/owner-claim-config.server';

export const installerJob = 'issue-triage';
export const installerScopes = ['spool:evidence','spool:issues','spool:propose'];
export const deploymentMatches = (env:Bindings) =>
 /^[a-f0-9]{40}$/.test(env.RER_DEPLOY_SOURCE ?? '') && env.RER_DEPLOY_VERSION === pkg.version;

export function installerSettings(env:Bindings) {
 const project = env.SPOOL_INSTALLER_PROJECT_ID;
 const installation = env.RER_OWNER_CLAIM_INSTALLATION_ID, issuer = env.RER_OWNER_CLAIM_ISSUER, origin = env.AUTH_ORIGIN;
 if (!project || !/^[a-zA-Z0-9._:-]{1,100}$/.test(project) || env.RER_DEMO === '1' ||
     !installation || (env.RER_INSTALLATION_ID && env.RER_INSTALLATION_ID !== installation) || !issuer ||
     !origin || env.RER_OWNER_CLAIM_APP_ORIGIN !== origin || !env.RER_OWNER_CLAIM_PUBLIC_KEYS || !env.RER_AGENT_INSTALLER_KEYS) return null;
 try {
  ownerClaimConfig(env);
  const keys: Record<string,JsonWebKey> = JSON.parse(env.RER_AGENT_INSTALLER_KEYS);
  if (!keys || typeof keys !== 'object' || Array.isArray(keys) || !Object.keys(keys).length) return null;
  const identities: Record<string,string> = Object.create(null);
  for (const [kid,key] of Object.entries(keys)) {
   if (!kid.trim() || !key || typeof key !== 'object' || key.kty !== 'EC' || key.crv !== 'P-256' || 'd' in key ||
       typeof key.x !== 'string' || typeof key.y !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key.x) || !/^[A-Za-z0-9_-]{43}$/.test(key.y)) return null;
   // The same kid can be rebound to another public signing key during a deployment.
   identities[kid] = key.x + '.' + key.y;
  }
  return {project, installation, issuer, origin, keys, keyRing:JSON.stringify(identities)};
 } catch { return null; }
}
