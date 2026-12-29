/** Why messages of a rule that an agent saved do not leave by themselves, in the same words on every surface. */
const rules: Record<string, string> = {
 no_yes: 'Every message waits for its own approval, because nobody has said yes to the rule sending by itself',
 asks_for_each: 'Every message waits for its own approval, as chosen for this project',
 recipient_changed: 'Every message waits for its own approval, because it now goes to someone else than was approved',
 approver_unavailable: 'Every message waits for its own approval, because someone who has to approve it has not said yes, or can no longer do so',
 agents_paused: 'Agents are paused. Messages wait up to a day and go out when agents resume', policy_unavailable: 'The Business policy has expired. Messages wait up to a day and go out once it is renewed',
 policy_unset: 'The agent policy has no answer for sending outside. Messages wait up to a day and go out once it has', policy_blocked: 'The agent policy never lets agents send outside',
 consent_revoked: 'The agent’s access was withdrawn', agent_revoked: 'The agent’s access was withdrawn', insufficient_scope: 'The agent may no longer work with alerts',
 sponsor_unavailable: 'The person the agent works for is no longer active', destination_unavailable: 'Its destination no longer exists', effect_surface_unsupported: 'The agent policy does not cover messages of saved rules',
};
export const sendingReason = (code: string) => rules[code] ?? 'It may not send now';

const waits: Record<string, string> = { approval_pending: 'It waits for a person’s approval', agents_paused: rules.agents_paused, policy_unavailable: rules.policy_unavailable, policy_unset: rules.policy_unset };
const ended: Record<string, string> = {
 approval_rejected: 'A person refused it', approval_expired: 'Nobody approved it in time',
 approval_unavailable: 'Spool could not verify the decision for this message', alert_too_old: 'It waited too long to be sent',
 ...Object.fromEntries(['policy_blocked', 'consent_revoked', 'agent_revoked', 'sponsor_unavailable', 'insufficient_scope', 'effect_surface_unsupported'].map(code => [code, rules[code]])),
};
/** Why one message was held back before anything was sent, and whether it still waits. Null for every other reason. */
export function heldBack(code: string | null | undefined): { why: string; waiting: boolean } | null {
 const why = code && (waits[code] ?? ended[code]);
 return why ? { why: `An agent saved this alert rule. ${why}.`, waiting: code in waits } : null;
}
