import { scrub } from '../privacy';
import { isShortId, normalizeShortId } from './format';
import { ensureShortIds } from './assign';
import { sentryLabelSql, shownShortId } from '../sentry-import/issue-label';
import { continuedIssueSql } from '../sentry-import/known-errors';

/** An issue shows the first ID it was given that still resolves to it, else its first ID
 * (merged into another issue). Aliases are the other IDs that resolve to it. */
export const primaryShortIdSql = (issue: string) => `COALESCE(
 (SELECT short_id FROM issue_short_ids WHERE project=${issue}.project AND assigned=${issue}.id AND issue=${issue}.id ORDER BY number LIMIT 1),
 (SELECT short_id FROM issue_short_ids WHERE project=${issue}.project AND assigned=${issue}.id ORDER BY number LIMIT 1))`;
export const shortIdColumnsSql = (issue = 'i') => `${primaryShortIdSql(issue)} short_id,
 (SELECT json_group_array(short_id) FROM (SELECT short_id FROM issue_short_ids WHERE project=${issue}.project AND issue=${issue}.id AND short_id IS NOT ${primaryShortIdSql(issue)} ORDER BY number)) short_id_aliases,
 (SELECT ${primaryShortIdSql('target')} FROM issue_short_ids moved JOIN issues target ON target.id=moved.issue AND target.project=moved.project WHERE moved.short_id=${primaryShortIdSql(issue)} AND moved.issue<>${issue}.id) short_id_resolves_to,
 ${sentryLabelSql(issue)}`;
/** An imported Sentry issue also carries Sentry's short ID and total, beside (never instead of) its own short ID:
 * one Spool short ID names one issue in the installation, and a Sentry ID can equal a native project's. */
export function decodeShortIds<T extends Record<string, any>>(row: T) {
 let aliases: unknown = [];
 try { aliases = JSON.parse(row.short_id_aliases ?? '[]'); } catch { /* none */ }
 const { sentry_short_id: sentry, sentry_count: total, sentry_user_count: users, sentry_assignee: assignee, imported_issue: imported, continued_in: continued, ...rest } = row;
 return { ...rest, short_id: row.short_id ?? null, short_id_aliases: Array.isArray(aliases) ? aliases.filter(value => typeof value === 'string') : [], short_id_resolves_to: row.short_id_resolves_to ?? null,
  ...typeof users==='string' && /^(0|[1-9][0-9]{0,14})$/.test(users) ? {sentry_user_count:Number(users)} : {},
  ...typeof assignee==='string' ? {sentry_assignee:scrub(assignee)} : {},
  ...typeof imported === 'string' ? { imported_issue: imported } : {}, ...typeof continued === 'string' ? { continued_in: continued } : {},
  ...shownShortId(sentry) ? { sentry_short_id: sentry } : {},
  ...typeof total === 'string' && /^(0|[1-9][0-9]{0,14})$/.test(total) ? { sentry_count: Number(total) } : {} };
}
/** An issue argument is its stored identity or any short ID/alias of this project, in any case. */
export async function resolveIssue(db: D1Database, project: string, value: string): Promise<{ issue: string; requested?: { id: string; shortId: string; alias: boolean } } | null> {
 if (/^[a-f0-9]{64}$/.test(value)) return { issue: value };
 if (!isShortId(value)) return null;
 const lookup = db.prepare(`SELECT s.issue,s.short_id,s.short_id<>${primaryShortIdSql('i')} alias FROM issue_short_ids s JOIN issues i ON i.id=s.issue AND i.project=s.project WHERE s.short_id=? AND s.project=?`).bind(normalizeShortId(value), project);
 // Sentry's short ID of an issue imported into this project answers as that issue's own first ID, so it follows a merge,
 // or as the live issue that continues it once the error happened here. The named issue is found first, so
 // that only one looks up what continues it.
 const sentry = db.prepare(`WITH named AS MATERIALIZED (SELECT x.id,x.project FROM issues x JOIN sentry_import_targets m ON m.kind='issue' AND m.id=x.id WHERE x.project=? AND json_extract(m.source,'$.shortId')=?)
  SELECT s.issue,s.short_id,s.short_id<>${primaryShortIdSql('i')} alias FROM named x CROSS JOIN issue_short_ids s ON s.project=x.project AND s.assigned=COALESCE(${continuedIssueSql('x')},x.id)
  JOIN issues i ON i.id=s.issue AND i.project=s.project ORDER BY s.number LIMIT 1`).bind(project, normalizeShortId(value));
 const find = async () => await lookup.first<{ issue: string; short_id: string; alias: number }>() ?? await sentry.first<{ issue: string; short_id: string; alias: number }>();
 let row = await find();
 if (!row) {
  await ensureShortIds(db, project);
  row = await find();
 }
 return row ? { issue: row.issue, requested: { id: value, shortId: row.short_id, alias: row.alias === 1 } } : null;
}
