import { currentReleaseSequenceSql } from './order';
import { readReleasePolicy, releasePolicyFence } from './policy';
import { resolutionBoundarySql, resolutionTarget, resolutionTargetFence, type Resolution, type ResolutionTarget } from './resolution';

const s = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);

/** What one triage choice writes to an issue. The owner's door and a dry run commit the same statements.
 * `answered` is the statement that returns the new revision, or nothing when the issue has moved on.
 * A dry run gives the `target` that was the newest release at the time it replays. */
export async function triageStatements(db: D1Database, issue: { id: string; project: string }, revision: number, state: string, resolution: Resolution, time: number, known?: ResolutionTarget | null) {
 const { id, project } = issue, policy = await readReleasePolicy(db, project), target = known === undefined ? await resolutionTarget(db, project, resolution) : known;
 const fence = known === undefined ? resolutionTargetFence(db, project, resolution, target) : null;
 return { answered: fence ? 3 : 2, statements: [
  ...fence ? [fence] : [], releasePolicyFence(db, project, policy.revision),
  s(db, "INSERT INTO alert_reactivation_markers SELECT project,id,revision+1 FROM issues WHERE id=? AND revision=? AND state='suppressed' AND ?='open' ON CONFLICT(project,issue) DO UPDATE SET revision=excluded.revision", id, revision, state),
  s(db, `UPDATE issues SET state=?,resolved_seq=CASE WHEN ?='resolved' THEN COALESCE(latest_release_seq,(SELECT MAX(seq) FROM releases WHERE project=issues.project),0) ELSE NULL END,latest_release_seq=COALESCE(latest_release_seq,(SELECT MAX(seq) FROM releases WHERE project=issues.project),0),revision=revision+1 WHERE id=? AND revision=? RETURNING revision`, state, state, id, revision),
  s(db, "INSERT INTO audit SELECT ?,?,'triage',?,? WHERE changes()=1 AND EXISTS(SELECT 1 FROM issues WHERE id=? AND revision=? AND state=?)", crypto.randomUUID(), project, JSON.stringify({ issue: id, state, revision: revision + 1 }), time, id, revision + 1, state),
  s(db, `INSERT INTO issue_resolutions(project,issue,mode,seen_without_release,updated,boundary_seq,observed_seq) SELECT i.project,i.id,?,0,?,${resolutionBoundarySql(resolution, target)},${currentReleaseSequenceSql('i')} FROM issues i WHERE i.id=? AND i.revision=? AND i.state=? AND changes()=1 ON CONFLICT(project,issue) DO UPDATE SET mode=excluded.mode,seen_without_release=0,updated=excluded.updated,boundary_seq=excluded.boundary_seq,observed_seq=excluded.observed_seq`, state === 'resolved' ? resolution.mode : 'current', time, id, revision + 1, state),
 ] };
}
