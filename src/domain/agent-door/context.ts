import type { AgentAuthority } from './native-authority';

export const localCredentialId=(clientId?:string)=>clientId?.startsWith('spool-key:')?clientId.slice(10):null;
export const agentActors = new WeakMap<Request, AgentAuthority>();
export const agentAuthority = (request: Request) => agentActors.get(request);

// The historical project key reads sanitized evidence without roster access.
export function showTriageFields(request: Request) {
 const actor=agentAuthority(request);
 return !!actor && !localCredentialId(actor.context.clientId) && (!!actor.installer || !!actor.context.consent);
}
