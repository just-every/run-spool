import { isShortId, normalizeShortId } from '../short-ids/format';

export type SentryIssueLabel = { shortId?: string; count?: string };
/** Sentry's own name for an issue (CHARGEDESK-WEB-DC) and its event total in
 * Sentry when it was captured. They travel in the imported issue's source
 * record, never in the native issue: its count is the events Spool holds, which
 * undo, archive restore and release watermarks read. A catch-up rewrites the
 * source record, so a later capture refreshes both in place. */
export function sentryIssueLabel(data: any): SentryIssueLabel {
  const label: SentryIssueLabel = {};
  if (isShortId(data?.shortId)) label.shortId = normalizeShortId(data.shortId);
  const count = typeof data?.count === 'string' ? data.count : Number.isSafeInteger(data?.count) ? String(data.count) : undefined;
  if (count !== undefined && /^(0|[1-9][0-9]{0,14})$/.test(count)) label.count = count;
  return label;
}
/** The label as an issue read shows it: the Sentry short ID and total, from the issue's own source record. */
export const sentryLabelSql = (issue: string) => `(SELECT json_extract(m.source,'$.shortId') FROM sentry_import_targets m WHERE m.kind='issue' AND m.id=${issue}.id) sentry_short_id,
 (SELECT json_extract(m.source,'$.count') FROM sentry_import_targets m WHERE m.kind='issue' AND m.id=${issue}.id) sentry_count`;
