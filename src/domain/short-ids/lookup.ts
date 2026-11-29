import { isShortId, normalizeShortId } from './format';
import { ensureShortIds } from './assign';
import { sentryLabelSql } from '../sentry-import/issue-label';

/** An issue shows the first ID it was given that still resolves to it, else its first ID
 * (merged into another issue). Aliases are the other IDs that resolve to it. */
export const primaryShortIdSql = (issue: string) => `COALESCE(
 (SELECT short_id FROM issue_short_ids WHERE project=${issue}.project AND assigned=${issue}.id AND issue=${issue}.id ORDER BY number LIMIT 1),
 (SELECT short_id FROM issue_short_ids WHERE project=${issue}.project AND assigned=${issue}.id ORDER BY number LIMIT 1))`;
const sentryShortIdSql = (issue: string) => `(SELECT json_extract(m.source,'$.shortId') FROM sentry_import_targets m WHERE m.kind='issue' AND m.id=${issue}.id)`;
export const shortIdColumnsSql = (issue = 'i') => `${primaryShortIdSql(issue)} short_id,
 (SELECT json_group_array(short_id) FROM (SELECT short_id FROM issue_short_ids WHERE project=${issue}.project AND issue=${issue}.id AND short_id IS NOT ${primaryShortIdSql(issue)} ORDER BY number)) short_id_aliases,
 (SELECT COALESCE(${sentryShortIdSql('target')},${primaryShortIdSql('target')}) FROM issue_short_ids moved JOIN issues target ON target.id=moved.issue AND target.project=moved.project WHERE moved.short_id=${primaryShortIdSql(issue)} AND moved.issue<>${issue}.id) short_id_resolves_to,
 ${sentryLabelSql(issue)}`;
/** An imported Sentry issue shows Sentry's short ID, and its own ID becomes an alias. */
export function decodeShortIds<T extends Record<string, any>>(row: T) {
 let aliases: unknown = [];
 try { aliases = JSON.parse(row.short_id_aliases ?? '[]'); } catch { /* none */ }
 const { sentry_short_id: sentry, sentry_count: total, ...rest } = row;
 const own: string | null = row.short_id ?? null, listed = Array.isArray(aliases) ? aliases.filter(value => typeof value === 'string') : [];
 const named = typeof sentry === 'string' && isShortId(sentry) ? sentry : null;
 return { ...rest, short_id: named ?? own, short_id_aliases: named && own ? [own, ...listed] : listed, short_id_resolves_to: row.short_id_resolves_to ?? null,
  ...typeof total === 'string' && /^(0|[1-9][0-9]{0,14})$/.test(total) ? { sentry_count: Number(total) } : {} };
}
/** An issue argument is its stored identity or any short ID/alias of this project, in any case. */
export async function resolveIssue(db: D1Database, project: string, value: string): Promise<{ issue: string; requested?: { id: string; shortId: string; alias: boolean } } | null> {
 if (/^[a-f0-9]{64}$/.test(value)) return { issue: value };
 if (!isShortId(value)) return null;
 const lookup = db.prepare(`SELECT s.issue,s.short_id,s.short_id<>${primaryShortIdSql('i')} alias FROM issue_short_ids s JOIN issues i ON i.id=s.issue AND i.project=s.project WHERE s.short_id=? AND s.project=?`).bind(normalizeShortId(value), project);
 let row = await lookup.first<{ issue: string; short_id: string; alias: number }>();
 if (!row) {
  await ensureShortIds(db, project);
  row = await lookup.first<{ issue: string; short_id: string; alias: number }>();
 }
 // Sentry's short ID of an issue imported into this project answers as that issue's own first ID, so it follows a merge.
 row ??= await db.prepare(`SELECT s.issue,s.short_id,s.short_id<>${primaryShortIdSql('i')} alias FROM issues x JOIN sentry_import_targets m ON m.kind='issue' AND m.id=x.id
  JOIN issue_short_ids s ON s.project=x.project AND s.assigned=x.id JOIN issues i ON i.id=s.issue AND i.project=s.project
  WHERE x.project=? AND json_extract(m.source,'$.shortId')=? ORDER BY s.number LIMIT 1`).bind(project, normalizeShortId(value)).first<{ issue: string; short_id: string; alias: number }>();
 return row ? { issue: row.issue, requested: { id: value, shortId: row.short_id, alias: row.alias === 1 } } : null;
}
