import type { Runtime } from '../../modules/agent-door/types.ts';
import type { Bindings } from '../../auth/bindings';
import type { Accepted } from '../erasure/custody';
import { decidePolicy } from '../../modules/agent-door/audit.ts';
import { policyState } from '../../modules/agent-door/policy-store.ts';
import { usesEffects } from '../../modules/agent-door/effect-admission.ts';
import { spoolAgentOptions } from './index.server';

/** What withdraws the yes an agent's erasure was accepted under, or null.
 * The request itself is not repeated: an expired consent, a renewed grant, a new
 * approval rule or an unreachable policy does not take back a decision already
 * made. Stop, a revocation, a sponsor who left and a rule that now blocks
 * deletion do, before the next step. */
export async function erasureStanding(env: Bindings, { person, agent, consent }: Accepted, now: () => number = Date.now): Promise<string | null> {
 const options = spoolAgentOptions(env), rt: Runtime = { options, tools: options.tools, now };
 const state = await policyState(rt);
 const current = await env.DB.prepare(`SELECT
  EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=1) AS stopped,
  EXISTS(SELECT 1 FROM agent_door_agents WHERE id=? AND revoked=1) AS revoked,
  EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND status='active' AND role='owner') AS sponsored`).bind(agent.id, person.id).first<{ stopped: number; revoked: number; sponsored: number }>();
 if (state.paused || state.localPaused || consent && current!.stopped) return 'agents_paused';
 if (current!.revoked || state.revoked.agents.includes(agent.id)) return 'agent_revoked';
 if (consent && state.revoked.consents.includes(consent)) return 'consent_revoked';
 if (!current!.sponsored) return 'sponsor_unavailable';
 const blocked = !usesEffects(state) && decidePolicy(rt, { document: state.document, revision: state.revision, usageToday: () => 0,
  call: { specialist: agent.specialist ?? null, agent: agent.id, classes: [{ class: 'destructive', facts: { measure: 1 } }] } }).result === 'blocked';
 return blocked ? 'policy_blocked' : null;
}
