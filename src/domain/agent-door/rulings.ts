import type { ApprovalMark } from '../../modules/agent-door/approvals.ts';
import type { PolicyState, Runtime } from '../../modules/agent-door/types.ts';
import { decidePolicy } from '../../modules/agent-door/audit.ts';
import { decisionDocument } from '../../modules/agent-door/legacy-policy.ts';
import { usesEffects } from '../../modules/agent-door/effect-admission.ts';
import { policyRefusal, policyState } from '../../modules/agent-door/policy-store.ts';
import { mintedByCurrentPerson } from '../credential-fence';
import { messageClasses, type ConfigurationKind, type StandingPrincipal } from './standing-yes';

/** One saved configuration at one revision. */
export type Saved = { kind: ConfigurationKind; project: string; id: string; revision: number; channel: string };
/** What a rule an agent saved may do now.
 *
 * A person's yes makes the messages of the rule Spool's own work. They go out while agents are paused, and until the
 * rule is turned off or changed, the agent's access is withdrawn or the company's policy says never. Without a yes
 * each message is the agent's work: its policy decides, and Pause holds it. */
export type Ruling = {
 /** itself: sends without asking. each: every message asks. held: may not send now. */
 state: 'itself' | 'each' | 'held'; code: string | null;
 yes: { people: { id: string; name: string }[]; at: number; audience: string[] | null } | null;
 /** Who has to say yes, and whether the policy counts each message, which the agent door does. */
 approvers: string[]; counted: boolean; revision: number | null;
 agent: { label: string };
 /** What holds for a recipient the yes does not name. */
 otherwise: Ruling | null;
};
export const rulingKey = (row: Pick<Saved, 'kind' | 'project' | 'id' | 'revision'>) => JSON.stringify([row.kind, row.project, row.id, row.revision]);
/** The ruling for one message, by the keys of the people or the place it goes to. */
export const rulingFor = (ruling: Ruling, audience: string[]) =>
 ruling.yes?.audience && audience.some(key => !ruling.yes!.audience!.includes(key)) ? ruling.otherwise! : ruling;

const keyPrefix = 'spool-key:';
/** An approval that said it covers the rule's messages, given before a rule kept its own yes. */
const earlierYes = `(SELECT json_object('approvals',json(a.approvals)) FROM agent_door_approvals a WHERE a.state='executed'
  AND json_extract(a.saved,'$.decision_id')=json_extract(c.principal,'$.operationId') AND json_extract(a.saved,'$.summary.standing') LIMIT 1)`;
type Facts = { key: string; channel: string; principal: string; actor: string; each: number; revoked: number; detached: number; current: number; earlier: string | null };

/** Reads every fact for all given rules in three calls, so a burst of rules costs no more than one. */
export async function rulingsFor(rt: Runtime, rows: Saved[]): Promise<Map<string, Ruling>> {
 const db = rt.options.db, found = new Map<string, Ruling>(), asked = new Map(rows.map(row => [rulingKey(row), row]));
 if (!asked.size) return found;
 const facts = (await db.prepare(`WITH q AS MATERIALIZED (SELECT json_extract(value,'$[0]') key,json_extract(value,'$[1]') kind,json_extract(value,'$[2]') project,json_extract(value,'$[3]') id,json_extract(value,'$[4]') revision,json_extract(value,'$[5]') channel FROM json_each(?))
  SELECT q.key,q.channel,c.principal,c.actor,
   EXISTS(SELECT 1 FROM spool_agent_custody e WHERE e.kind='alert-each' AND e.id=c.project AND e.project=c.project) each,
   coalesce((SELECT revoked FROM agent_door_agents WHERE id=json_extract(c.principal,'$.agent.id')),0) revoked,
   json_extract(c.principal,'$.consent') IS NOT NULL AND coalesce((SELECT stopped FROM bs_settings WHERE singleton=1),1)<>0 detached,
   substr(coalesce(json_extract(c.principal,'$.clientId'),''),1,${keyPrefix.length})<>'${keyPrefix}' OR EXISTS(SELECT 1 FROM credentials WHERE hash=substr(json_extract(c.principal,'$.clientId'),${keyPrefix.length + 1})
    AND minted_by=json_extract(c.principal,'$.person.id') AND kind='agent' AND revoked IS NULL AND ${mintedByCurrentPerson}) current,
   CASE WHEN json_extract(c.principal,'$.yes') IS NULL THEN ${earlierYes} END earlier
  FROM q JOIN spool_agent_custody c ON c.kind=q.kind AND c.id=q.id AND c.project=q.project AND json_extract(c.principal,'$.revision')=q.revision`)
  .bind(JSON.stringify([...asked].map(([key, row]) => [key, row.kind, row.project, row.id, row.revision, row.channel]))).all<Facts>()).results;
 if (!facts.length) return found;
 const rules = facts.map(row => ({ ...row, principal: JSON.parse(row.principal) as StandingPrincipal })).map(row => ({ ...row, yes: yesOf(row.principal, row.earlier) }));
 const state = await policyState(rt), wanted = [...new Set(rules.flatMap(rule => [rule.principal.person.id, ...rule.yes?.by ?? []]))];
 const people = new Map((await db.prepare(`SELECT o.id,o.display_name name FROM oa_operators o WHERE o.id IN (SELECT value FROM json_each(?)) AND o.status='active'
  AND (o.role='owner' OR EXISTS(SELECT 1 FROM spool_members m WHERE m.operator_id=o.id AND m.state='active'))`).bind(JSON.stringify(wanted)).all<{ id: string; name: string }>()).results.map(row => [row.id, row]));
 for (const rule of rules) found.set(rule.key, decide(rt, state, rule, people, asked.get(rule.key)!));
 return found;
}

type Yes = { by: string[]; at: number; audience: string[] | null; missing: string[] };
function yesOf(principal: StandingPrincipal, earlier: string | null): Yes | null {
 if (principal.yes) return { ...principal.yes, missing: principal.yes.missing ?? [] };
 if (!earlier) return null;
 const marks = (JSON.parse(earlier) as { approvals: ApprovalMark[] }).approvals;
 return marks.length ? { by: [...new Set(marks.map(mark => mark.person))], at: Math.max(...marks.map(mark => Date.parse(mark.at))), audience: null, missing: [] } : null;
}

function decide(rt: Runtime, state: PolicyState, rule: Pick<Facts, 'each' | 'revoked' | 'detached' | 'current' | 'actor'> & { principal: StandingPrincipal; yes: Yes | null }, people: Map<string, { id: string; name: string }>, row: Saved): Ruling {
 const { principal, yes } = rule, classes = messageClasses(row.project, row.channel);
 const base = { yes: null, approvers: [] as string[], counted: false, revision: state.revision, agent: { label: String(JSON.parse(rule.actor).label) }, otherwise: null };
 const held = (code: string): Ruling => ({ ...base, state: 'held', code });
 if (principal.consent && state.revoked.consents.includes(principal.consent)) return held('consent_revoked');
 if (rule.revoked || rule.detached || !rule.current || state.revoked.agents.includes(principal.agent.id)) return held('agent_revoked');
 if (!people.has(principal.person.id)) return held('sponsor_unavailable');
 const effects = usesEffects(state), document = effects ? state.document : decisionDocument(state, { scopes: principal.scopes, agent: principal.agent } as Parameters<typeof decisionDocument>[1]);
 const decision = document && decidePolicy(rt, { document, revision: state.revision, usageToday: () => 0, call: { specialist: principal.agent.specialist ?? null, agent: principal.agent.id, classes } });
 if (decision?.result === 'blocked') return held('policy_blocked');
 const without = (code: string): Ruling => {
  const refusal = policyRefusal(rt, state, classes.map(item => item.class));
  if (refusal) return held(refusal.code);
  if (effects) return held('effect_surface_unsupported');
  if (!decision || decision.result === 'unset') return held('policy_unset');
  if (decision.result === 'approval') return { ...base, state: 'each', code, approvers: decision.approvers! };
  const limits = new Set(document!.rules.filter(item => item.max_per_day !== undefined).map(item => item.id));
  return { ...base, state: 'itself', code: null, counted: decision.classes.some(item => limits.has(item.rule!)) };
 };
 if (rule.each) return without('asks_for_each');
 if (!yes) return without('no_yes');
 const named = yes.by.map(id => people.get(id));
 if (yes.missing.length || named.some(person => !person)) return without('approver_unavailable');
 return { ...base, state: 'itself', code: null, yes: { people: named.map(person => person!), at: yes.at, audience: yes.audience }, otherwise: without('recipient_changed') };
}
