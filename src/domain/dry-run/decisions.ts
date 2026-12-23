import { auditCommit, auditedBatch } from '../audit/context';
import { releaseOrderSql } from '../releases/order';
import type { Resolution, ResolutionTarget } from '../releases/resolution';
import { triageStatements } from '../releases/triage';
import { planSuppression, suppressionFences, suppressionStatements } from '../suppression/model';
import { scheduleSuppression } from '../suppression/schedule';

/** What people do with an issue: `resolve` is what the Resolve button does, until it is seen again. */
export const decisionActions = ['resolve', 'resolve_in_current_release', 'resolve_in_next_release', 'archive', 'archive_until', 'archive_until_escalating', 'archive_until_count', 'archive_until_users', 'reopen'] as const;
export type Decision = { action: typeof decisionActions[number]; until?: number; count?: number };
export type Decided = { item: number; at: number; action: Decision['action']; applied: number };

const resolutions: Partial<Record<Decision['action'], Resolution['mode']>> = { resolve: 'plain', resolve_in_current_release: 'current', resolve_in_next_release: 'next' };
function archive({ action, until, count }: Decision) {
 const reason = 'Archived in the old service';
 return action === 'archive_until' ? { mode: 'until', until, reason } : action === 'archive_until_count' ? { mode: 'count', count, reason }
  : action === 'archive_until_users' ? { mode: 'users', users: count, reason } : { mode: action === 'archive' ? 'forever' : 'escalating', reason };
}

/** Do to every issue this problem became what the team did to it, with the statements the live doors commit. */
export async function decide(storage: DurableObjectStorage, db: D1Database, project: string, item: number, at: number, decision: Decision) {
 const issues = storage.sql.exec<{ id: string; project: string; revision: number; count: number }>(
  "SELECT id,project,revision,count FROM issues WHERE id IN (SELECT issue FROM dry_run_outcomes WHERE item=? AND outcome='accepted')", item).toArray();
 for (const issue of issues) {
  const mode = resolutions[decision.action];
  if (mode || decision.action === 'reopen') {
   const newest = mode === 'next' ? await db.prepare(`SELECT name,seq FROM releases WHERE project=? AND created<=? ORDER BY ${releaseOrderSql('releases', 'DESC')} LIMIT 1`).bind(project, at).first<ResolutionTarget>() : null;
   const { statements } = await triageStatements(db, issue, issue.revision, mode ? 'resolved' : 'open', { mode: mode ?? 'current' }, at, newest);
   await auditedBatch(db, [...statements, db.prepare('DELETE FROM spool_authority_guards')]);
  } else {
   const plan = await planSuppression(db, project, issue, archive(decision), at);
   await auditedBatch(db, [...suppressionFences(db, plan), ...suppressionStatements(db, plan, crypto.randomUUID(), at), auditCommit(db), db.prepare('DELETE FROM operator_guards')]);
  }
 }
 storage.sql.exec('INSERT INTO dry_run_decisions VALUES(?,?,?,?)', item, at, decision.action, issues.length);
}

/** End each archive whose condition is met. The minute schedule does this live: here it runs in
 * the minute after the last event, when a count is highest, and in the minute of `time` for a deadline. */
export async function endArchives(storage: DurableObjectStorage, env: { DB: D1Database }, time: number) {
 if (!storage.sql.exec("SELECT 1 FROM issue_suppressions WHERE state='active' AND mode<>'forever' LIMIT 1").toArray().length) return;
 const { last } = storage.sql.exec<{ last: number | null }>('SELECT MAX(at) last FROM dry_run_outcomes').one(), next = (Math.floor((last ?? time) / 60000) + 1) * 60000;
 if (next < time) await scheduleSuppression(env, next);
 await scheduleSuppression(env, Math.max(last ?? 0, Math.floor(time / 60000) * 60000));
}
