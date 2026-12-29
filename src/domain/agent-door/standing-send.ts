import { quietRelease, statement as s } from '../alerts/types';
import { standingTool, type StandingPrincipal } from './standing-yes';

export type MessageKind = 'alert-mail' | 'alert-webhook' | 'followup';
export type Message = { id: string; project: string; config_id: string; attempts: number; next_at: number; state: string; code: string | null; since: number | null; principal: StandingPrincipal };

/** A message waits under these reasons and is looked at again; any other reason ends it. */
export const waitingCodes = ['approval_pending', 'agents_paused', 'policy_unavailable', 'policy_unset', 'decision_busy', 'call_in_progress', 'rate_limited', 'execution_failed'];
/** The reasons that end a message of an agent's rule before it is sent. */
export const closingCodes = ['alert_too_old', 'approval_expired', 'approval_rejected', 'approval_unavailable', 'policy_blocked', 'consent_revoked', 'agent_revoked', 'sponsor_unavailable', 'insufficient_scope', 'destination_unavailable', 'effect_surface_unsupported', 'unauthenticated'];
const waits = JSON.stringify(waitingCodes);
// The next minute's run looks at a waiting message again. A failed step waits a little longer.
const again = 50000, afterFailure = 5 * 60000;
/** An alert older than this is no longer news: it is closed and shown, not sent late. A quiet night still fits. */
export const messageLife = quietRelease;

const queued = `namespace='spool.'||? AND id IN (SELECT value FROM json_each(?)) AND state='queued'`;
/** Ends messages that may not leave. They stay visible with the reason, and a person can send them again. */
export function closeMessages(db: D1Database, kind: MessageKind, project: string, ids: string[], code: string, now: number): D1PreparedStatement[] {
 const list = JSON.stringify(ids);
 if (kind !== 'alert-webhook') return [s(db, `UPDATE ${kind === 'followup' ? 'follow_up_notices' : 'alert_mail_jobs'} SET state='blocked',code=?,next_at=? WHERE project=? AND state='queued' AND id IN (SELECT value FROM json_each(?))`, code, now, project, list)];
 return [
  s(db, `INSERT INTO integration_resolutions(namespace,id,delivery_id,at,outcome) SELECT namespace,lower(hex(randomblob(16))),id,?,? FROM integration_deliveries WHERE ${queued}`, now, JSON.stringify({ kind: 'rejected', code }), project, list),
  s(db, `UPDATE alert_intents SET code=? WHERE project=? AND id IN (SELECT id FROM integration_deliveries WHERE ${queued})`, code, project, project, list),
  s(db, `UPDATE integration_deliveries SET state='rejected' WHERE ${queued}`, project, list),
 ];
}
function waitMessage(db: D1Database, kind: MessageKind, row: Pick<Message, 'id' | 'project' | 'attempts'>, code: string, until: number): D1PreparedStatement[] {
 if (kind !== 'alert-webhook') return [s(db, `UPDATE ${kind === 'followup' ? 'follow_up_notices' : 'alert_mail_jobs'} SET code=?,next_at=? WHERE id=? AND state='queued' AND attempts=?`, code, until, row.id, row.attempts)];
 return [
  s(db, `UPDATE alert_intents SET code=? WHERE project=? AND id=(SELECT id FROM integration_deliveries WHERE namespace='spool.'||? AND id=? AND state='queued' AND attempts=?)`, code, row.project, row.project, row.id, row.attempts),
  s(db, `UPDATE integration_deliveries SET next_at=? WHERE namespace='spool.'||? AND id=? AND state='queued' AND attempts=?`, until, row.project, row.id, row.attempts),
 ];
}
// A manual resend can reuse both delivery and attempt number. Only the
// question currently bound to the queue may authorize a provider claim.
export async function answeringMessage(db: D1Database, kind: MessageKind, row: Message, item: string, now: number) {
 return !!await s(db, `SELECT 1 FROM spool_standing_requests m JOIN agent_door_approvals a ON a.id=m.approval
  WHERE m.tool=? AND m.project=? AND m.delivery=? AND m.attempt=? AND m.ended IS NULL AND m.expires>?
   AND a.state='executing' AND json_extract(a.saved,'$.principal.continuationItemId')=?
   AND EXISTS(SELECT 1 FROM spool_work_gates WHERE name='standing_messages_v1')`,
  standingTool(kind), row.project, row.id, row.attempts + 1, now, item).first();
}

/** A message whose request was answered is due at once, whatever it waited for. */
export async function readyMessage(db: D1Database, kind: MessageKind, row: Message, now: number) {
 if (!row.code || !waitingCodes.includes(row.code)) return;
 if (kind !== 'alert-webhook') await s(db, `UPDATE ${kind === 'followup' ? 'follow_up_notices' : 'alert_mail_jobs'} SET code=NULL,next_at=min(next_at,?) WHERE id=? AND state='queued' AND attempts=?`, now, row.id, row.attempts).run();
 else await db.batch([
  s(db, `UPDATE integration_deliveries SET next_at=min(next_at,?) WHERE namespace='spool.'||? AND id=? AND state='queued' AND attempts=?`, now, row.project, row.id, row.attempts),
  s(db, 'UPDATE alert_intents SET code=NULL WHERE project=? AND id=?', row.project, row.id),
 ]);
}
/** Makes waiting messages due now, after a new policy, an answer or a yes. */
export const wakeMessages = (db: D1Database, now: number, project: string | null = null, id: string | null = null): D1PreparedStatement[] => [
 s(db, `UPDATE alert_mail_jobs SET next_at=? WHERE state='queued' AND next_at>? AND code IN (SELECT value FROM json_each(?)) AND (? IS NULL OR project=?) AND (? IS NULL OR id=?)`, now, now, waits, project, project, id, id),
 s(db, `UPDATE follow_up_notices SET next_at=? WHERE state='queued' AND next_at>? AND code IN (SELECT value FROM json_each(?)) AND (? IS NULL OR project=?) AND (? IS NULL OR id=?)`, now, now, waits, project, project, id, id),
 s(db, `UPDATE integration_deliveries SET next_at=? WHERE state='queued' AND next_at>? AND EXISTS(SELECT 1 FROM alert_intents i WHERE i.id=integration_deliveries.id AND 'spool.'||i.project=integration_deliveries.namespace
  AND i.code IN (SELECT value FROM json_each(?)) AND (? IS NULL OR i.project=?) AND (? IS NULL OR i.id=?))`, now, now, waits, project, project, id, id),
];
/** A partial answer may still leave a question. A final answer has already settled its own attempt. */
export async function wakeAnswered(db: D1Database, approval: string, now: number) {
 const asked = await s(db, 'SELECT project,delivery FROM spool_standing_requests WHERE approval=?', approval).first<{ project: string; delivery: string }>();
 if (asked) await db.batch(wakeMessages(db, now, asked.project, asked.delivery));
}
/** Records why a message did not leave in this run. */
export function settled(db: D1Database, kind: MessageKind, row: Pick<Message, 'id' | 'project' | 'attempts'>, result: { code?: string; until?: number }, now: number): D1PreparedStatement[] {
 const code = result.code ?? 'execution_failed', until = result.until ?? now + (code === 'execution_failed' ? afterFailure : again);
 // A follow-up notice has no age at which it ends, so a failing one ends here.
 const wait = waitingCodes.includes(code) && !(kind === 'followup' && code === 'execution_failed');
 return wait ? waitMessage(db, kind, row, code, until) : closeMessages(db, kind, row.project, [row.id], code, now);
}
/** A waiting alert this old is closed instead of looked at again. */
export const isOld = (row: Pick<Message, 'since'>, now: number) => row.since !== null && row.since <= now - messageLife;

/** A new policy or a yes to the whole rule can replace a still-live question. Release only those links,
 * in the same batch as retiring the questions. A concurrent No or an elapsed deadline wins. */
export function supersedeRequests(db: D1Database, now: number, where: string, ...values: string[]) {
 const pending = `state='pending' AND json_type(saved,'$.args.id')='text' AND json_type(saved,'$.args.item')='text' AND ${where}`;
 return [
  s(db, `DELETE FROM spool_standing_requests WHERE ended IS NULL AND expires>? AND approval IN
   (SELECT id FROM agent_door_approvals WHERE ${pending})`, now, ...values),
  s(db, `UPDATE agent_door_approvals SET state='expired' WHERE ${pending}`, ...values),
 ];
}

/** Closes every alert of agent-saved rules in the project that has waited past its life.
 * One with a request a person can still answer keeps waiting for that answer. */
export async function closeOldMessages(db: D1Database, kind: MessageKind, row: Message, revision: number | null, now: number): Promise<boolean> {
 if (kind === 'followup' || !isOld(row, now) || row.code && !waitingCodes.includes(row.code)) return false;
 const source = kind === 'alert-mail' ? `JOIN alert_mail_jobs d ON d.id=i.id` : `JOIN integration_deliveries d ON d.id=i.id AND d.namespace='spool.'||i.project`;
 const code = kind === 'alert-mail' ? 'd.code' : 'i.code';
 const old = (await s(db, `SELECT i.id FROM alert_intents i ${source} JOIN alert_rules r ON r.id=i.rule_id AND r.project=i.project AND r.revision=i.rule_revision
  JOIN spool_agent_custody c ON c.kind='alert' AND c.id=r.id AND c.project=r.project AND json_extract(c.principal,'$.revision')=r.revision
  LEFT JOIN alert_suppressed q ON q.delivery_id=i.id
  WHERE i.project=? AND d.state='queued' AND d.next_at<=? AND max(i.created,coalesce(q.released_at,0))<=? AND (${code} IS NULL OR ${code} IN (SELECT value FROM json_each(?)))
   AND NOT EXISTS (SELECT 1 FROM spool_standing_requests m JOIN agent_door_approvals a ON a.id=m.approval
    WHERE m.tool=? AND m.project=i.project AND m.delivery=i.id AND m.attempt=d.attempts+1
     AND a.state IN ('pending','executing') AND json_extract(a.saved,'$.revision') IS ? AND m.expires>?)
  ORDER BY i.created LIMIT 500`, row.project, now, now - messageLife, waits, standingTool(kind), revision, now).all<{ id: string }>()).results.map(item => item.id);
 if (old.length) await db.batch([...closeMessages(db, kind, row.project, old, 'alert_too_old', now),
  s(db, `UPDATE agent_door_approvals SET state='expired' WHERE state='pending' AND id IN
   (SELECT approval FROM spool_standing_requests WHERE tool=? AND project=? AND delivery IN (SELECT value FROM json_each(?)))`, standingTool(kind), row.project, JSON.stringify(old))]);
 return old.includes(row.id);
}

// The native link survives changes to next_at. 0143 records a No in the native queue in the answer
// transaction, and settles elapsed deadlines before the scheduler chooses any work.
export async function requestFor(db: D1Database, kind: MessageKind, row: Message, revision: number | null, now: number): Promise<{ state: 'none' } | { state: 'open'; until: number } | { state: 'ended'; code: string }> {
 const request = await s(db, `SELECT m.approval,a.state,m.expires,m.ended,json_extract(a.saved,'$.revision') revision
  FROM spool_standing_requests m LEFT JOIN agent_door_approvals a ON a.id=m.approval
  WHERE m.tool=? AND m.project=? AND m.delivery=? AND m.attempt=?`, standingTool(kind), row.project, row.id, row.attempts + 1)
  .first<{ approval: string; state: string | null; expires: number | null; ended: string | null; revision: number | null }>();
 if (!request) return { state: 'none' };
 if (request.state === 'executing') return { state: 'open', until: now + again };
 if (request.state !== 'pending' || request.expires === null) return { state: 'ended', code: 'approval_unavailable' };
 if (request.expires <= now) return { state: 'ended', code: 'approval_expired' };
 if (request.ended) return { state: 'ended', code: 'approval_unavailable' };
 if (request.revision === revision) return { state: 'open', until: request.expires };
 await db.batch(supersedeRequests(db, now, 'id=?', request.approval));
 return { state: 'none' };
}

/** One request belongs to one attempt; its due time tells a new request from an earlier one. */
export const itemOf = (row: Message) => `${row.id}:${row.attempts + 1}:${row.next_at.toString(36)}`;
export const attemptItem = (row: Pick<Message, 'id' | 'attempts'>, item: unknown) => {
 const attempt = `${row.id}:${row.attempts + 1}`;
 return typeof item === 'string' && (item === attempt || item.startsWith(attempt + ':') && /^[0-9a-z]{1,12}$/.test(item.slice(attempt.length + 1)));
};
