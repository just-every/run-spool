import type { ClassAndFacts, PolicyState, Principal, Runtime, ToolContext } from '../../modules/agent-door/types.ts';
import type { PolicyDocument } from '../../modules/agent-door/policy/document.ts';
import { usage, usageToday, decidePolicy } from '../../modules/agent-door/audit.ts';
import { decisionDocument } from '../../modules/agent-door/legacy-policy.ts';
import { usesEffects } from '../../modules/agent-door/effect-admission.ts';
import { digest, livePrincipal } from '../../modules/agent-door/execution.ts';
import { matchingRefs } from '../../modules/agent-door/people.ts';
import { policyRefusal, policyState } from '../../modules/agent-door/policy-store.ts';
import { ToolRefusal } from '../../modules/agent-door/errors.ts';
import { isOncall } from '../alerts/oncall';
import { ruleConditions } from './rule-conditions';
import { requireReviewedTest } from '../alerts/destination-tests.server';
import { previewGuard } from '../alerts/preview';
import { ruleInput } from '../alerts/rules';
import type { Bindings } from '../../auth/bindings';
import type { AlertEnvironment } from '../alerts/types';
import { defaultConfig } from '../alerts/filters';
import { destinationHash, findDestination } from '../alerts/destinations.server';
import { ruleLimits, ruleMoments, ruleRate, type RuleTerms } from '../alerts/rule-words';
import { authorizedMembersStatement, keptRecipients, resolveTarget } from '../alerts/targets';
import { scrub } from '../privacy';

export type StandingEnvironment = Bindings & AlertEnvironment;
export type ConfigurationKind = 'alert' | 'followup';
/** One person's yes to a saved configuration's own messages. It belongs to one
 * revision, and names the people or places it covers by key, never by address. */
export type StandingYes = { by: string[]; at: number; approval?: string; audience: string[] };
export type StandingPrincipal = { person: { id: string }; agent: { id: string; name: string; specialist?: string | null }; scopes: string[];
 clientId?: string; consent?: string; operationId: string; idempotencyKey: string; revision: number; yes?: StandingYes };
export type Recipient = { key: string; label: string };
type Route = { channel: string; destination: string };

export const standingTool = (kind: string) => `spool.workers.${kind.replaceAll('-', '_')}`;
export const wayOf = (channel: string, kind?: string) => channel === 'mail' ? 'email' : kind === 'slack' || kind === 'oncall' ? kind : 'signed webhook';
/** What sending one message is to the company's policy. */
export const messageClasses = (project: string, channel: string): ClassAndFacts[] => [{ class: 'live', facts: { measure: 1, service: project } },
 { class: 'external', facts: { measure: 1, counterparty: 'known', provider: channel === 'webhook' ? 'configured webhook' : 'configured notification', step: 'native standing notification' } }];

/** Who a saved route reaches now. A person is known by membership, a mailbox or endpoint by a keyed hash. */
export async function recipientsOf(env: StandingEnvironment, project: string, route: Route): Promise<{ way: string; people: Recipient[] }> {
 const found = await findDestination(env, project, route.destination, route.channel);
 if (found.kind === 'target') {
  const chosen = await resolveTarget(env, project, found);
  const named = new Map((await authorizedMembersStatement(env.DB, project).all<{ member: string; name: string | null }>()).results.map(row => [row.member, row.name]));
  return { way: 'email', people: chosen.map(row => ({ key: `member:${row.member}`, label: named.get(row.member) ? `${named.get(row.member)} <${row.email}>` : row.email })) };
 }
 if (found.kind === 'oncall') return { way: 'oncall', people: [{ key: await destinationHash(env, JSON.stringify(['oncall', found.endpoint, found.service, found.environment])), label: `The person on call: ${found.label} (${new URL(found.endpoint).host})` }] };
 const way = wayOf(route.channel, found.kind), address = found.kind === 'slack' ? found.channelId! : found.recipient ?? found.url!;
 if (route.channel === 'mail' && found.followsOwner) return { way, people: [{ key: 'installation-owner', label: address }] };
 const label = found.kind === 'slack' ? `Slack: ${found.label}` : route.channel === 'mail' ? address : `${found.label} (${new URL(address).host})`;
 return { way, people: [{ key: await destinationHash(env, JSON.stringify([way, route.channel === 'mail' ? address.toLowerCase() : address])), label }] };
}

const askEach = { kind: 'alert-each' };
/** The owner's choice to be asked for every message of agent-saved rules in a project. */
export const asksForEach = async (db: D1Database, project: string) =>
 !!await db.prepare('SELECT 1 FROM spool_agent_custody WHERE kind=? AND id=? AND project=?').bind(askEach.kind, project, project).first();
export const askForEach = (db: D1Database, project: string, each: boolean, person: { id: string; name: string }) => each
 ? db.prepare('INSERT INTO spool_agent_custody(kind,id,project,principal,actor) VALUES(?,?,?,?,?) ON CONFLICT(kind,id) DO NOTHING')
  .bind(askEach.kind, project, project, JSON.stringify({ person: { id: person.id } }), JSON.stringify({ kind: 'person', person, label: person.name }))
 : db.prepare('DELETE FROM spool_agent_custody WHERE kind=? AND id=? AND project=?').bind(askEach.kind, project, project);

export type Standing = {
 /** itself: sends without asking. each: every message asks. held: may not send now. */
 state: 'itself' | 'each' | 'held'; code: string | null;
 /** Set only when a person's yes answers a policy that says ask first. */
 yes: { people: { id: string; name: string }[]; saved: StandingYes } | null;
 approvers: string[]; revision: number | null;
 decided: { principal: Principal; state: PolicyState; document: PolicyDocument; sums: Record<string, number>; decision: ReturnType<typeof decidePolicy> } | null;
};
/** Decides, from what is true now, whether a saved configuration may send by itself to `audience`. */
export async function standingNow(rt: Runtime, saved: StandingPrincipal, scope: string, project: string, channel: string, audience: string[]): Promise<Standing> {
 const db = rt.options.db, state = await policyState(rt), classes = messageClasses(project, channel);
 const answer = (value: Partial<Standing> & Pick<Standing, 'state' | 'code'>): Standing => ({ yes: null, approvers: [], revision: state.revision, decided: null, ...value });
 const held = (code: string) => answer({ state: 'held', code });
 if (saved.consent && state.revoked.consents.includes(saved.consent)) return held('consent_revoked');
 const refusal = policyRefusal(rt, state, classes.map(item => item.class));
 if (refusal) return held(refusal.code);
 if (saved.consent && await rt.options.people.businessStopped()) return held('agents_paused');
 if (usesEffects(state)) return held('effect_surface_unsupported');
 const person = await rt.options.people.person(saved.person.id);
 const principal = person && await livePrincipal(rt, { person, agent: saved.agent, scopes: saved.scopes, clientId: saved.clientId, consent: saved.consent });
 if (!principal) return held(person?.active ? 'agent_revoked' : 'sponsor_unavailable');
 if (!principal.scopes.includes(scope)) return held('insufficient_scope');
 const document = decisionDocument(state, principal);
 if (!document) return held('policy_unset');
 const sums = await usage(rt, document, principal);
 const decision = decidePolicy(rt, { document, revision: state.revision, usageToday: usageToday(sums),
  call: { specialist: saved.agent.specialist ?? null, agent: saved.agent.id, classes } });
 const decided = { principal, state, document, sums, decision };
 if (decision.result === 'blocked' || decision.result === 'unset') return held(`policy_${decision.result}`);
 if (decision.result !== 'approval') return answer({ state: 'itself', code: null });
 const approvers = decision.approvers!, each = (code: string) => answer({ state: 'each', code, approvers });
 if (await asksForEach(db, project)) return each('asks_for_each');
 if (!saved.yes) return each('no_yes');
 const people = (await Promise.all(saved.yes.by.map(id => rt.options.people.person(id)))).filter(found => found?.active).map(found => found!);
 const given = (await Promise.all(people.map(found => matchingRefs(rt, found, saved.person.id, approvers)))).flat();
 if (approvers.some(ref => !given.includes(ref))) return each('approver_unavailable');
 if (!audience.length || audience.some(key => !saved.yes!.audience.includes(key))) return each('recipient_changed');
 return answer({ state: 'itself', code: null, approvers, decided, yes: { people: people.map(({ id, name }) => ({ id, name })), saved: saved.yes } });
}

type Configuration = { revision: number; name: string; on: boolean; terms: RuleTerms | null } & Route;
export async function savedConfiguration(db: D1Database, kind: ConfigurationKind, project: string, id: string): Promise<(Configuration & { principal: StandingPrincipal | null }) | null> {
 const row = kind === 'alert'
  ? await db.prepare(`SELECT r.revision,r.name,r.enabled,r.channel,r.destination,r.kinds,r.window_ms,r.threshold,c.config,a.principal FROM alert_rules r
    LEFT JOIN alert_rule_configs c ON c.rule_id=r.id LEFT JOIN spool_agent_custody a ON a.kind='alert' AND a.id=r.id AND a.project=r.project WHERE r.project=? AND r.id=?`).bind(project, id).first<any>()
  : await db.prepare(`SELECT f.revision,f.destination IS NOT NULL enabled,f.channel,f.destination,a.principal FROM follow_up_settings f
    LEFT JOIN spool_agent_custody a ON a.kind='followup' AND a.id=f.project AND a.project=f.project WHERE f.project=? AND f.project=?`).bind(project, id).first<any>();
 if (!row) return null;
 const principal: StandingPrincipal | null = row.principal ? JSON.parse(row.principal) : null;
 return { revision: row.revision, name: row.name ?? 'Overdue work', on: !!row.enabled, channel: row.channel, destination: row.destination,
  terms: kind === 'alert' ? { kinds: JSON.parse(row.kinds), windowMs: row.window_ms, threshold: row.threshold, config: row.config ? JSON.parse(row.config) : defaultConfig() } : null,
  principal: principal?.revision === row.revision ? principal : null };
}

type Arguments = Record<string, any>;
/** The configuration a tool call would save. */
const requested = async (env: StandingEnvironment, kind: ConfigurationKind, args: Arguments): Promise<Configuration> => ({ revision: 0, name: scrub(String(args.name ?? 'Overdue work')), on: kind === 'alert' ? !!args.enabled : args.destination !== null,
 channel: args.channel ?? 'mail', destination: args.destination, terms: kind === 'alert' ? { kinds: args.kinds, windowMs: args.windowMs, threshold: args.threshold, config: await ruleConditions(env, args) ?? defaultConfig() } : null });
const idOf = (kind: ConfigurationKind, args: Arguments) => String(kind === 'alert' ? args.id : args.project);

function widens(prior: RuleTerms, next: RuleTerms) {
 return JSON.stringify(prior.config) !== JSON.stringify(next.config) || next.kinds.some(kind => !prior.kinds.includes(kind)) ||
  next.kinds.includes('spike') && (prior.windowMs !== next.windowMs || next.threshold < prior.threshold);
}
/** The yes that already covers this save: the same people, the same way, and no more messages. */
async function coveringYes(env: StandingEnvironment, kind: ConfigurationKind, args: Arguments): Promise<StandingYes | null> {
 const prior = await savedConfiguration(env.DB, kind, args.project, idOf(kind, args)), next = await requested(env, kind, args), yes = prior?.principal?.yes;
 if (!prior?.on || !yes || prior.channel !== next.channel || prior.destination !== next.destination || prior.terms && widens(prior.terms, next.terms!)) return null;
 const { people } = await recipientsOf(env, args.project, next);
 return people.length && people.every(row => yes.audience.includes(row.key)) && !await asksForEach(env.DB, args.project) ? yes : null;
}

/** Refuses a rule that could not be turned on, before a person is asked to approve it. */
export async function savableRule(env: StandingEnvironment, args: Arguments) {
 const { project, id, idempotency_key: _key, conditions: _conditions, ...input } = args, refused = (cause: unknown, next: string) => {
  const reason = (cause as Error).message;
  throw new ToolRefusal('native_refused', reason, { status: 400, reason, next });
 };
 const oncall = isOncall(String(args.destination));
 try { await requireReviewedTest(env, project, String(args.destination), String(args.channel)); }
 catch (cause) {
  refused(cause, `Send the test with spool.alerts.test. ${oncall ? 'When Oncall took it, call spool.alerts.review_test' : 'When it has arrived, the owner opens Alerts, Rules, Manage destinations and rules, and presses Review passing test'}. Then preview and send the rule again.`);
 }
 try {
  const config = await ruleConditions(env, args), rule = ruleInput(config ? { ...input, config } : input, env, project, !!id);
  await previewGuard(env, project, id ?? null, rule);
 } catch (cause) { refused(cause, `Call spool.alerts.preview with exactly this rule and pass its token as previewToken to ${id ? 'spool.alerts.update' : 'spool.alerts.create'}.`); }
}

/** Saving something that sends is itself the decision to send, unless a yes already covers it. */
export async function savingClasses(env: StandingEnvironment, kind: ConfigurationKind, args: Arguments): Promise<ClassAndFacts[]> {
 const next = await requested(env, kind, args), live: ClassAndFacts = { class: 'live', facts: { measure: 1, service: String(args.project) } };
 if (!next.on || await coveringYes(env, kind, args)) return [live];
 let way = wayOf(next.channel);
 // An unknown destination is refused by the native save itself.
 try { way = (await recipientsOf(env, args.project, next)).way; } catch { /* Named by its channel alone. */ }
 return [live, { class: 'external', facts: { measure: 1, counterparty: 'known', provider: way, step: 'messages of this rule' } }];
}

/** What a save's approvers said yes to, written with the save. */
export async function yesForSave(env: StandingEnvironment, kind: ConfigurationKind, args: Arguments, ctx: ToolContext): Promise<StandingYes | undefined> {
 const next = await requested(env, kind, args);
 if (!next.on || await asksForEach(env.DB, args.project)) return undefined;
 const covered = await coveringYes(env, kind, args);
 if (covered) return covered;
 if (!ctx.approvers.length) return undefined;
 const { people } = await recipientsOf(env, args.project, next);
 const approval = await env.DB.prepare("SELECT id FROM agent_door_approvals WHERE json_extract(saved,'$.decision_id')=?").bind(ctx.operationId).first<{ id: string }>();
 return { by: ctx.approvers.map(person => person.id), at: ctx.now(), ...approval ? { approval: approval.id } : {}, audience: people.map(row => row.key) };
}

/** What one message is, for a person who is asked about it. */
export async function messageSummary(env: StandingEnvironment, kind: string, row: { id: string; project: string; channel: string; destination: string; name?: string; body: string }) {
 const body = JSON.parse(row.body), kept = kind === 'alert-mail' ? await keptRecipients(env, row) : null;
 const { people } = await recipientsOf(env, row.project, row);
 return kind === 'followup'
  ? { target: { id: row.id, name: 'Overdue work' }, recipients: people.map(person => person.label), items: [`One message about work that waited too long: ${body.reason}`, `Project ${row.project}`, 'This request is for this one message'] }
  : { target: { id: row.id, name: scrub(String(body.title)) }, recipients: kept?.length ? kept.map(member => member.email) : people.map(person => person.label),
   items: [`One message of the alert rule “${scrub(row.name!)}”`, `Project ${row.project}`, 'This request is for this one message. On the Agents page you can let the rule send by itself'] };
}

export type StandingSummary = { target: { id: string; name: string }; recipients: string[]; items: string[] };
async function describe(env: StandingEnvironment, project: string, id: string, next: Configuration, dropped: boolean): Promise<StandingSummary> {
 const { way, people } = await recipientsOf(env, project, next), each = await asksForEach(env.DB, project), limits = next.terms && ruleLimits(next.terms.config);
 const by = { email: 'By email', slack: 'In Slack', 'signed webhook': 'By signed webhook', oncall: 'As a page through Oncall' }[way]!;
 return { target: { id, name: next.name }, recipients: people.map(row => row.label), items: [
  ...next.terms ? ruleMoments(next.terms) : ['Sends when work in this project has waited too long, for example an alert nobody answered'],
  ...limits ? [limits] : dropped ? ['For every error: the filters this rule had are removed'] : [],
  people.length ? `${by}, to the ${people.length === 1 ? 'recipient' : `${people.length} recipients`} named above` : 'It reaches nobody at the moment',
  next.terms ? ruleRate(next.terms) : 'At most one message for each piece of overdue work',
  ...each ? ['You chose to be asked for each message: every one waits for its own yes']
   : ['With your yes it sends by itself from then on. It does not ask for each message', 'It asks again before it writes to anyone else, another way, more often or about more errors', 'Pause, turning it off or withdrawing the agent stops it at once'],
 ] };
}
/** The approval text for a save. */
export async function savingSummary(env: StandingEnvironment, kind: ConfigurationKind, args: Arguments): Promise<StandingSummary> {
 const prior = await savedConfiguration(env.DB, kind, args.project, idOf(kind, args));
 const project = scrub((await env.DB.prepare('SELECT name FROM projects WHERE id=?').bind(args.project).first<{ name: string }>())?.name ?? String(args.project));
 const lead = kind === 'followup' ? `For ${project}`
  : prior?.on ? `Changes an alert rule that is on in ${project}. Until you say yes it stays as it is` : `Turns this alert rule on in ${project}`;
 try {
  const summary = await describe(env, args.project, idOf(kind, args), await requested(env, kind, args), !!prior?.terms && !!ruleLimits(prior.terms.config));
  return { ...summary, items: [lead, ...summary.items] };
 }
 catch (cause) { throw new ToolRefusal('native_refused', 'Native action refused', { status: 400, reason: (cause as Error).message }); }
}
/** The same text for something already saved, with the digest a person's answer names. */
export async function savedSummary(env: StandingEnvironment, project: string, id: string, saved: Configuration) {
 const summary = await describe(env, project, id, saved, false);
 return { summary, summary_sha256: await digest(summary) };
}
