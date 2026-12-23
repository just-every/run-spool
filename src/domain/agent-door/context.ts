import type { AgentAuthority } from './native-authority';

export const localCredentialId=(clientId?:string)=>clientId?.startsWith('spool-key:')?clientId.slice(10):null;
/** An agent the owner let in themselves, with a key from /agents/keys. */
const ownKey=(clientId?:string)=>!!clientId?.startsWith('own-key:');
export const agentActors = new WeakMap<Request, AgentAuthority>();
export const agentAuthority = (request: Request) => agentActors.get(request);

// The historical project key reads sanitized evidence without roster access.
export function showTriageFields(request: Request) {
 const actor=agentAuthority(request);
 return !!actor && (!!actor.installer || !!actor.context.consent || ownKey(actor.context.clientId));
}
