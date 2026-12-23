import type { ClassAndFacts, ToolContext } from '../../modules/agent-door/types.ts';
import { digest } from '../../modules/agent-door/execution.ts';
import { ToolRefusal } from '../../modules/agent-door/errors.ts';
import { isOncall } from '../alerts/oncall';
import { ruleConditions } from './rule-conditions';
import { requireReviewedTest } from '../alerts/destination-tests.server';
import { previewGuard } from '../alerts/preview';
import { ruleInput } from '../alerts/rules';
import type { Bindings } from '../../auth/bindings';
import type { AlertEnvironment } from '../alerts/types';
import { defaultConfig } from '../alerts/filters';
import { destinationHash, findDestination, type Destination } from '../alerts/destinations.server';
import { ruleLimits, ruleMoments, ruleRate, type RuleTerms } from '../alerts/rule-words';
import { authorizedMembersStatement, keptRecipients, resolveTarget, type TargetDestination } from '../alerts/targets';
import { scrub } from '../privacy';

export type StandingEnvironment = Bindings & AlertEnvironment;
export type ConfigurationKind = 'alert' | 'followup';
/** A person's yes to a saved configuration's own messages. It belongs to one revision, and names the people or
 * places it covers by key, never by address. `missing` lists approvers of the policy who have not answered yet. */
export type StandingYes = { by: string[]; at: number; audience: string[]; missing?: string[] };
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
 const way = wayOf(route.channel, found.kind), key = await placeKey(env, found);
 if (found.kind === 'oncall') return { way, people: [{ key, label: `The person on call: ${found.label} (${new URL(found.endpoint).host})` }] };
 return { way, people: [{ key, label: found.kind === 'slack' ? `Slack: ${found.label}` : route.channel === 'mail' ? found.recipient! : `${found.label} (${new URL(found.url!).host})` }] };
}
/** The key a yes keeps for one mailbox, channel, endpoint or Oncall service. */
export async function placeKey(env: AlertEnvironment, place: Exclude<Destination, TargetDestination>) {
 if (place.channel === 'mail' && place.followsOwner) return 'installation-owner';
 const way = wayOf(place.channel, place.kind);
 return destinationHash(env, JSON.stringify(place.kind === 'oncall' ? [way, place.endpoint, place.service, place.environment]
  : [way, place.channel === 'mail' ? place.recipient!.toLowerCase() : place.kind === 'slack' ? place.channelId : place.url]));
}

const askEach = { kind: 'alert-each' };
/** The owner's choice to be asked for every message of agent-saved rules in a project. */
export const asksForEach = async (db: D1Database, project: string) =>
 !!await db.prepare('SELECT 1 FROM spool_agent_custody WHERE kind=? AND id=? AND project=?').bind(askEach.kind, project, project).first();
export const askForEach = (db: D1Database, project: string, each: boolean, person: { id: string; name: string }) => each
 ? db.prepare('INSERT INTO spool_agent_custody(kind,id,project,principal,actor) VALUES(?,?,?,?,?) ON CONFLICT(kind,id) DO NOTHING')
  .bind(askEach.kind, project, project, JSON.stringify({ person: { id: person.id } }), JSON.stringify({ kind: 'person', person, label: person.name }))
 : db.prepare('DELETE FROM spool_agent_custody WHERE kind=? AND id=? AND project=?').bind(askEach.kind, project, project);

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
 return people.length && people.every(row => yes.audience.includes(row.key)) && !yes.missing?.length && !await asksForEach(env.DB, args.project) ? yes : null;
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
 return { by: ctx.approvers.map(person => person.id), at: ctx.now(), audience: people.map(row => row.key) };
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
   : ['With your yes it sends by itself from then on. It does not ask for each message', 'It asks again before it writes to anyone else, another way, more often or about more errors', 'It goes on while agents are paused. Turning the rule off, or withdrawing the agent’s access, ends it at once'],
 ] };
}
/** The approval text for a save. */
export async function savingSummary(env: StandingEnvironment, kind: ConfigurationKind, args: Arguments): Promise<StandingSummary> {
 const prior = await savedConfiguration(env.DB, kind, args.project, idOf(kind, args));
 const project = scrub((await env.DB.prepare('SELECT name FROM projects WHERE id=?').bind(args.project).first<{ name: string }>())?.name ?? String(args.project));
 const lead = kind === 'followup' ? `For ${project}`
  : prior?.on ? `Changes an alert rule that is on in ${project}. Until you say yes it stays as it is` : `Turns this alert rule on in ${project}`;
 try {
  const next = await requested(env, kind, args), summary = await describe(env, args.project, idOf(kind, args), next, !!prior?.terms && !!ruleLimits(prior.terms.config));
  const moments = (saved: { terms: RuleTerms | null }) => saved.terms ? ruleMoments(saved.terms).join('. ') : '', before = prior?.on ? moments(prior) : '';
  return { ...summary, items: [lead, ...summary.items, ...before && before !== moments(next) ? [`Until now: ${before}`] : []] };
 }
 catch (cause) { throw new ToolRefusal('native_refused', 'Native action refused', { status: 400, reason: (cause as Error).message }); }
}
/** The same text for something already saved, with the digest a person's answer names. */
export async function savedSummary(env: StandingEnvironment, project: string, id: string, saved: Configuration) {
 const summary = await describe(env, project, id, saved, false);
 return { summary, summary_sha256: await digest(summary) };
}
