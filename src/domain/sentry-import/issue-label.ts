import { isShortId, normalizeShortId } from '../short-ids/format';
import { scrub } from '../privacy';
import { continuedIssueSql, importedIssueSql } from './known-errors';

export type SentryIssueLabel = { shortId?: string; count?: string; userCount?: string; assignedTo?: string };
/** Sentry's own name for an issue (CHARGEDESK-WEB-DC) and its event total in
 * Sentry when it was captured, shown beside Spool's own short ID. They travel in the imported issue's source
 * record, never in the native issue: its count is the events Spool holds, which
 * undo, archive restore and release watermarks read. A catch-up rewrites the
 * source record, so a later capture refreshes both in place. */
export function sentryIssueLabel(data: any): SentryIssueLabel {
  const label: SentryIssueLabel = {};
  const id = typeof data?.shortId === 'string' ? normalizeShortId(data.shortId) : undefined;
  // A short ID the title scrubber would change (a credential-shaped slug) is not kept.
  if (id !== undefined && shownShortId(id)) label.shortId = id;
  const count = typeof data?.count === 'string' ? data.count : Number.isSafeInteger(data?.count) ? String(data.count) : undefined;
  if (count !== undefined && totalPattern.test(count)) label.count = count;
  const users = typeof data.userCount === 'string' || Number.isSafeInteger(data.userCount) ? String(data.userCount) : '';
  if (totalPattern.test(users)) label.userCount = users;
  const actor=data.assignedTo;
  if (actor && ['user','team'].includes(actor.type) && typeof actor.name==='string' && actor.name.trim() && actor.name.length<=160 && !/[\u0000-\u001f\u007f]/.test(actor.name)) {
    label.assignedTo=actor.type+' · '+scrub(actor.name);
  }
  return label;
}
const totalPattern = /^(0|[1-9][0-9]{0,14})$/;
/** A stored short ID is shown only while the current scrubber leaves it unchanged. */
export const shownShortId = (id: unknown): id is string => isShortId(id) && scrub(id) === id;
/** The shape a stored label must have. An archive checks only this, so a later scrubber
 * pattern hides a stored short ID on read instead of refusing the whole archive. */
export const storedLabel = (label: Record<string, unknown>) => Object.keys(label).every(key => ['shortId', 'count', 'userCount', 'assignedTo'].includes(key))
  && (label.shortId === undefined || isShortId(label.shortId) && normalizeShortId(label.shortId) === label.shortId)
  && (label.count === undefined || typeof label.count === 'string' && totalPattern.test(label.count))
  && (label.userCount === undefined || typeof label.userCount === 'string' && totalPattern.test(label.userCount))
  && (label.assignedTo === undefined || typeof label.assignedTo === 'string' && /^(user|team) · [^\x00-\x1f\x7f]{1,190}$/.test(label.assignedTo));
/** The label as an issue read shows it: the Sentry short ID and total, from the issue's own source record
 * or, for a live issue that continues an imported one, from that one's. */
export const sentryLabelSql = (issue: string) => {
  const label = (name: string) => `(SELECT json_extract(m.source,'$.${name}') FROM sentry_import_targets m WHERE m.kind='issue' AND m.id=COALESCE(${importedIssueSql(issue)},${issue}.id))`;
  return `${label('shortId')} sentry_short_id, ${label('count')} sentry_count, ${label('userCount')} sentry_user_count, ${label('assignedTo')} sentry_assignee,
 ${importedIssueSql(issue)} imported_issue, ${continuedIssueSql(issue)} continued_in`;
};
