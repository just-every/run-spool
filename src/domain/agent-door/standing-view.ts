import type { Person, Runtime } from '../../modules/agent-door/types.ts';
import { matchingRefs } from '../../modules/agent-door/people.ts';
import { statement as s } from '../alerts/types';
import { auditCommit } from '../audit/context';
import { ownerBatch, type OwnerSession } from '../owner-authority';
import { spoolAgentOptions } from './index.server';
import { rulingFor, rulingKey, rulingsFor, type Ruling } from './rulings';
import { closingCodes, wakeMessages } from './standing-send';
import { asksForEach, recipientsOf, savedConfiguration, savedSummary, standingTool, type ConfigurationKind, type StandingEnvironment, type StandingSummary, type StandingYes } from './standing-yes';

/** One rule an agent saved, as its owner and its agent need to see it. */
export type Sending = {
 kind: ConfigurationKind; project: string; projectName: string; id: string; name: string; revision: number;
 state: Ruling['state']; code: string | null; approvers: string[]; sponsor: string; preparedBy: string;
 yes: { by: string[]; at: number } | null;
 /** Queued messages; messages closed unsent in the last week; people a later change added. */
 waiting: number; unsent: number; newcomers: string[];
 summary: StandingSummary | null; summary_sha256: string | null;
};
export const runtimeFor = (env: StandingEnvironment, now: () => number = Date.now): Runtime => {
 const options = spoolAgentOptions(env);
 return { options, tools: options.tools, now };
};
const week = 7 * 86400000;

async function counts(db: D1Database, kind: ConfigurationKind, project: string, id: string, now: number) {
 const codes = JSON.stringify(closingCodes);
 return (await (kind === 'alert'
  ? s(db, `SELECT coalesce(sum(j.state='queued' OR d.state='queued'),0) waiting,
     coalesce(sum(i.created>=? AND (j.state='blocked' AND j.code IN (SELECT value FROM json_each(?)) OR d.state='rejected' AND i.code IN (SELECT value FROM json_each(?)))),0) unsent
     FROM alert_intents i JOIN alert_rules r ON r.id=i.rule_id AND r.revision=i.rule_revision LEFT JOIN alert_mail_jobs j ON j.id=i.id LEFT JOIN integration_deliveries d ON d.id=i.id AND d.namespace='spool.'||i.project
     WHERE i.project=? AND i.rule_id=?`, now - week, codes, codes, project, id)
  : s(db, `SELECT coalesce(sum(state='queued'),0) waiting,coalesce(sum(state='blocked' AND next_at>=? AND code IN (SELECT value FROM json_each(?))),0) unsent FROM follow_up_notices
     WHERE project=? AND destination NOT LIKE 'member:%'`, now - week, codes, project)).first<{ waiting: number; unsent: number }>())!;
}

type Listed = { kind: ConfigurationKind; project: string; name: string; id: string; revision: number; channel: string };
async function sendingOf(env: StandingEnvironment, rt: Runtime, row: Listed, ruling: Ruling): Promise<Sending | null> {
 const { kind, project, id } = row, saved = await savedConfiguration(env.DB, kind, project, id);
 if (!saved?.on || !saved.principal || saved.revision !== row.revision) return null;
 const { principal } = saved, route = await recipientsOf(env, project, saved).catch(() => null), people = route?.people ?? [];
 const named = ruling.yes?.audience, known = named ? people.filter(person => named.includes(person.key)) : people;
 // Someone who joined later is left out until a person says yes again. When nobody named is left, the yes no longer holds.
 const now = rulingFor(ruling, (known.length ? known : people).map(person => person.key));
 // A place that no longer exists cannot be agreed to.
 const text = route && await savedSummary(env, project, id, saved);
 return { kind, project, projectName: row.name, id, name: saved.name, revision: saved.revision, approvers: now.approvers.length ? now.approvers : ruling.otherwise?.approvers ?? [], sponsor: principal.person.id,
  preparedBy: ruling.agent.label,
  state: route ? now.state : 'held', code: route || now.state === 'held' ? now.code : 'destination_unavailable',
  yes: now.yes && { by: now.yes.people.map(person => person.name), at: now.yes.at },
  ...await counts(env.DB, kind, project, id, rt.now()),
  newcomers: now.yes ? people.filter(person => !known.includes(person)).map(person => person.label) : [],
  summary: text ? text.summary : null, summary_sha256: text ? text.summary_sha256 : null };
}
// More rules than this are read in the project's own alert list.
const listed = 40;
/** The rules agents saved that are on now, in one project or in all. */
export async function sendingRules(env: StandingEnvironment, rt: Runtime, project: string | null = null, only: { kind: ConfigurationKind; id: string } | null = null): Promise<Sending[]> {
 const rows = (await s(env.DB, `SELECT * FROM (SELECT 'alert' kind,r.project,p.name,r.id,r.revision,r.channel FROM alert_rules r JOIN projects p ON p.id=r.project JOIN spool_agent_custody c ON c.kind='alert' AND c.id=r.id AND c.project=r.project
   AND json_extract(c.principal,'$.revision')=r.revision WHERE r.enabled=1
  UNION ALL SELECT 'followup',f.project,p.name,f.project,f.revision,f.channel FROM follow_up_settings f JOIN projects p ON p.id=f.project JOIN spool_agent_custody c ON c.kind='followup' AND c.id=f.project AND c.project=f.project
   AND json_extract(c.principal,'$.revision')=f.revision WHERE f.destination IS NOT NULL AND NOT EXISTS(SELECT 1 FROM spool_follow_up_alternates a WHERE a.project=f.project))
  WHERE (?1 IS NULL OR project=?1) AND (?2 IS NULL OR kind=?2 AND id=?3) ORDER BY project,kind,id LIMIT ${listed}`, project, only?.kind ?? null, only?.id ?? null).all<Listed>()).results;
 const rulings = await rulingsFor(rt, rows), found: Sending[] = [];
 for (const row of rows) { const ruling = rulings.get(rulingKey(row)), item = ruling && await sendingOf(env, rt, row, ruling); if (item) found.push(item); }
 return found;
}
/** Whether a person may answer for this rule under the policy that asks. */
export const mayAnswer = async (rt: Runtime, person: Person, rule: Pick<Sending, 'approvers' | 'sponsor'>) => (await matchingRefs(rt, person, rule.sponsor, rule.approvers)).length > 0;
/** Something a person should know: it wants to send and may not, or it leaves someone out. */
export const needsYes = (rule: Sending) => rule.state === 'held' || rule.newcomers.length > 0 || rule.state === 'each' && (rule.code !== 'asks_for_each' || rule.waiting > 0);

const why: Record<string, string> = {
 no_yes: 'Every message waits for its own approval, because nobody has said yes to the rule sending by itself',
 asks_for_each: 'Every message waits for its own approval, as chosen for this project',
 recipient_changed: 'Every message waits for its own approval, because it now goes to someone else than was approved',
 approver_unavailable: 'Every message waits for its own approval, because someone who has to approve it has not said yes, or can no longer do so',
 agents_paused: 'Agents are paused. Messages wait up to a day and go out when agents resume', policy_unavailable: 'The Business policy has expired. Messages wait up to a day and go out once it is renewed',
 policy_unset: 'The agent policy has no answer for sending outside. Messages wait up to a day and go out once it has', policy_blocked: 'The agent policy never lets agents send outside',
 consent_revoked: 'The agent’s access was withdrawn', agent_revoked: 'The agent’s access was withdrawn', insufficient_scope: 'The agent may no longer work with alerts',
 sponsor_unavailable: 'The person the agent works for is no longer active', destination_unavailable: 'Its destination no longer exists', effect_surface_unsupported: 'The agent policy does not cover messages of saved rules',
};
export const sendingReason = (code: string) => why[code] ?? 'It may not send now';
/** How a rule that an agent saved sends, and what ends it: the same words beside the rule and on the Agents page. */
export const sendingNote = (rule: Sending) => rule.state === 'held' ? `May not send. ${sendingReason(rule.code ?? '')}.` : rule.state === 'each' ? `${sendingReason(rule.code ?? '')}.`
 : rule.yes ? 'Sends by itself, also while agents are paused. Turning the rule off, or withdrawing the agent’s access, ends it.'
 : 'Sends by itself, as the agent policy allows. Its messages wait while agents are paused.';
/** What the agent that saved a rule reads about it. */
export const agentSending = (rule: Sending | undefined, on: boolean) => !on ? { state: 'off' } : !rule ? { state: 'by_itself' } : {
 state: rule.state === 'itself' ? 'by_itself' : rule.state === 'each' ? 'asks_for_each_message' : 'may_not_send',
 ...rule.code ? { code: rule.code, reason: sendingReason(rule.code) } : {}, waiting: rule.waiting, unsent_last_7_days: rule.unsent, ...rule.yes ? { while_agents_are_paused: 'goes on' } : {},
 ...rule.newcomers.length ? { not_told_yet: rule.newcomers.length } : {},
 ...needsYes(rule) ? { next: rule.state === 'each' || rule.state === 'itself' ? 'Ask the owner to open Agents and let this rule send by itself. One yes is enough.' : 'Tell the owner. Alerts of this rule reach nobody until it is settled.' } : {},
};

export type YesResult = { status: 200 | 403 | 404 | 409; code?: string };
/** One person's yes to a rule that is already saved. */
export async function sayYes(env: StandingEnvironment, session: OwnerSession, kind: ConfigurationKind, project: string, id: string, body: { revision?: unknown; summary_sha256?: unknown }): Promise<YesResult> {
 const db = env.DB, rt = runtimeFor(env), [rule] = await sendingRules(env, rt, project, { kind, id });
 if (!rule) return { status: 404, code: 'not_found' };
 if (body.revision !== rule.revision) return { status: 409, code: 'revision_conflict' };
 if (body.summary_sha256 !== rule.summary_sha256) return { status: 409, code: 'approval_summary_mismatch' };
 const person = await rt.options.people.person(session.operator.id);
 if (!person?.active || !rule.approvers.length || await asksForEach(db, project)) return { status: 409, code: 'approval_evidence_changed' };
 if (!await mayAnswer(rt, person, rule)) return { status: 403, code: 'forbidden' };
 const saved = (await savedConfiguration(db, kind, project, id))!, audience = (await recipientsOf(env, project, saved)).people.map(item => item.key);
 const prior = saved.principal!.yes, same = !!prior && prior.audience.length === audience.length && audience.every(key => prior.audience.includes(key));
 const by = same ? [...new Set([...prior.by, person.id])] : [person.id];
 const given = (await Promise.all(by.map(async each => { const found = await rt.options.people.person(each); return found?.active ? matchingRefs(rt, found, rule.sponsor, rule.approvers) : []; }))).flat();
 const missing = rule.approvers.filter(ref => !given.includes(ref));
 const yes: StandingYes = { by, at: rt.now(), audience, ...missing.length ? { missing } : {} };
 const [written] = await ownerBatch(db, session, [
  s(db, `UPDATE spool_agent_custody SET principal=json_set(principal,'$.yes',json(?)) WHERE kind=? AND id=? AND project=? AND json_extract(principal,'$.revision')=? AND json_extract(principal,'$.yes.at') IS ?`,
   JSON.stringify(yes), kind, id, project, rule.revision, prior?.at ?? null), auditCommit(db, 'changes()=1')]);
 if (!written.meta.changes) return { status: 409, code: 'revision_conflict' };
 // Once everyone the policy names has said yes, the requests for single messages are answered with it.
 if (!missing.length) await db.batch([
  s(db, `UPDATE agent_door_approvals SET state='expired' WHERE state='pending' AND json_extract(saved,'$.tool') IN (?,?) AND json_extract(saved,'$.args.id') IN (${kind === 'alert' ? 'SELECT id FROM alert_intents WHERE project=? AND rule_id=?' : 'SELECT id FROM follow_up_notices WHERE project=? AND project=?'})`,
   ...kind === 'alert' ? [standingTool('alert-mail'), standingTool('alert-webhook')] : [standingTool('followup'), standingTool('followup')], project, id),
  ...wakeMessages(db, rt.now(), project)]);
 return { status: 200 };
}
