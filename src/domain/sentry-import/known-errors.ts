import { AnyMap } from '@jridgewell/trace-mapping';
import { auditedBatch } from '../audit/context';
import { auditSubject, projectAuditLabel, serviceActor } from '../audit/identity';
import type { Envelope } from '../privacy';
import { sourceMapFile } from '../source-map-path';
import { liveKeys, vendored } from './known-keys';

// An error Sentry already held gets one live issue here, which continues the
// imported one. Imported history stays on the imported issue, marked as such;
// the live issue starts from the decision people had made about it and counts
// only what this installation received.
const s = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);
export const knownAuditKinds = ['import_known', 'import_continued'];
// Compared without column affinity, so the (project,kind,issue) audit index finds the fact.
const linked = (kind: string, project: string, issue: string) => `(SELECT json_extract(link.detail,'$.known') FROM audit link
 WHERE link.project=${project} AND link.kind='${kind}' AND json_extract(link.detail,'$.issue')=+(${issue}) ORDER BY link.created DESC,link.rowid DESC LIMIT 1)`;
/** The imported issue this live issue continues. */
export const importedIssueSql = (issue = 'i') => linked('import_known', issue + '.project', issue + '.id');
/** The live issue that continues this imported issue. */
export const continuedInSql = (project: string, issue: string) => linked('import_continued', project, issue);
export const continuedIssueSql = (issue = 'i') => continuedInSql(issue + '.project', issue + '.id');

export interface KnownError { imported: string; from: string; state: string; resolved: number | null; latest: number | null }

/** Where a held source map puts a live event: its in-app files and the lines around the failure. */
async function mappedPlace(db: D1Database, project: string, event: Envelope, diagnosis: any[]): Promise<{ files: string[]; lines: string[] } | undefined> {
  if (!diagnosis.some(row => row.status === 'mapped')) return undefined;
  const sent = event.sentry!.exceptions.at(-1)?.stacktrace?.frames ?? [];
  const inApp = (at: any) => sent.find(frame => (frame.abs_path ?? frame.filename) === at.file && frame.lineno === at.line && (frame.colno ?? 0) - 1 === at.column)?.in_app !== false;
  const frames = diagnosis.filter(row => row.status === 'mapped' && inApp(row.generated) && !vendored(row.original.file));
  if (!frames.length) return undefined;
  const { original, artifactDigest } = frames[0];
  const artifact = await s(db, 'SELECT payload FROM artifacts WHERE project=? AND release=? AND build=? AND digest=? LIMIT 1', project, event.release, event.build, artifactDigest).first<{ payload: string }>();
  const map = artifact && new AnyMap(JSON.parse(artifact.payload)), source = map ? map.resolvedSources.findIndex(name => sourceMapFile(name ?? '') === original.file) : -1;
  const text = map?.sourcesContent?.[source]?.split('\n') ?? [];
  return { files: frames.map(row => row.original.file), lines: [-2, -1, 0].map(at => text[original.line + at] ?? '') };
}

/** Only an imported project's first capture of an issue asks. When several imported
 * issues match, the one people would least like to miss decides. */
export async function knownError(db: D1Database, project: string, event: Envelope, issue: string, diagnosis: string): Promise<KnownError | null> {
  if (!event.sentry || !project.startsWith('sentry-') || await s(db, 'SELECT 1 FROM issues WHERE id=?', issue).first()) return null;
  const keys = liveKeys(event, issue, await mappedPlace(db, project, event, JSON.parse(diagnosis)));
  return s(db, `WITH matched AS (
    SELECT x.id imported,COALESCE(${continuedIssueSql('x')},x.id) held,m.source FROM issues x CROSS JOIN sentry_import_targets m ON m.kind='issue' AND m.id=x.id
    WHERE x.project=? AND x.algorithm='sentry-import-v1' AND EXISTS(SELECT 1 FROM json_each(m.source,'$.known') k WHERE k.value IN (SELECT value FROM json_each(?))))
   SELECT f.imported,i.id "from",i.state,i.latest_release_seq latest,
    CASE WHEN i.state<>'resolved' THEN NULL WHEN i.id=f.imported THEN COALESCE((SELECT r.seq FROM releases r WHERE r.project=i.project AND r.name=json_extract(f.source,'$.resolution.release')),i.resolved_seq) ELSE i.resolved_seq END resolved
   FROM matched f JOIN issues i ON i.id=f.held AND i.project=?
   ORDER BY CASE i.state WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END,i.last_seen DESC,i.id LIMIT 1`, project, JSON.stringify(keys), project).first<KnownError>();
}

const fact = (db: D1Database, project: string, kind: string, issue: string, known: string, time: number, when: string, ...args: unknown[]) =>
  s(db, `INSERT INTO audit(id,project,kind,detail,created) SELECT ?,?,'${kind}',json_object('issue',?,'known',?),? WHERE ${when}`, crypto.randomUUID(), project, issue, known, time, ...args);

/** Runs inside the admission batch, after the live issue's row and before its event. */
export function continueKnownError(db: D1Database, project: string, issue: string, known: KnownError, time: number): D1PreparedStatement[] {
  const fresh = 'EXISTS(SELECT 1 FROM issues i WHERE i.id=? AND i.project=? AND i.revision=0 AND i.count=0)', own = [issue, project], { from, imported } = known;
  return [
    fact(db, project, 'import_known', issue, imported, time, fresh, ...own),
    fact(db, project, 'import_continued', imported, issue, time, fresh, ...own),
    s(db, `INSERT INTO issue_resolutions(project,issue,mode,seen_without_release,updated,boundary_seq,observed_seq)
     SELECT i.project,?,COALESCE(z.mode,json_extract(m.source,'$.resolution.mode'),'current'),0,?,?,COALESCE(z.observed_seq,i.latest_release_seq,0)
     FROM issues i LEFT JOIN issue_resolutions z ON z.project=i.project AND z.issue=i.id LEFT JOIN sentry_import_targets m ON m.kind='issue' AND m.id=i.id
     WHERE i.id=? AND i.project=? AND i.state='resolved' AND ${fresh} ON CONFLICT(project,issue) DO NOTHING`, issue, time, known.resolved, from, project, ...own),
    s(db, `INSERT INTO issue_suppressions(id,project,issue,mode,reason,deadline,occurrence_target,user_target,window_ms,forecast,started,state,ended,historical,observed_count)
     SELECT ?,project,?,mode,reason,deadline,occurrence_target,user_target,window_ms,forecast,started,state,ended,historical,observed_count
     FROM issue_suppressions WHERE project=? AND issue=? AND state='active' AND historical=0 AND ${fresh}`, crypto.randomUUID(), issue, project, from, ...own),
    s(db, `INSERT INTO issue_assignments(project,issue,label,updated) SELECT project,?,label,? FROM issue_assignments WHERE project=? AND issue=? AND ${fresh} ON CONFLICT DO NOTHING`, issue, time, project, from, ...own),
    s(db, `UPDATE issue_priorities SET manual=(SELECT p.manual FROM issue_priorities p WHERE p.project=? AND p.issue=?) WHERE project=? AND issue=? AND ${fresh}`, project, from, project, issue, ...own),
  ];
}

/** After an import is applied or undone: an issue Sentry also received while both were
 * connected joins the live issue that already holds it, and a removed one leaves it. */
export async function linkLiveIssues(db: D1Database) {
  const stale = `kind IN ('import_known','import_continued') AND EXISTS(SELECT 1 FROM projects p WHERE p.id=audit.project AND p.id GLOB 'sentry-*')
   AND NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=json_extract(audit.detail,CASE audit.kind WHEN 'import_known' THEN '$.known' ELSE '$.issue' END))`;
  await db.prepare(`DELETE FROM audit WHERE ${stale}`).run();
  const { results } = await db.prepare(`SELECT x.project,x.id imported,i.id issue FROM issues x CROSS JOIN sentry_import_targets m ON m.kind='issue' AND m.id=x.id
   JOIN json_each(m.source,'$.known') k ON k.value GLOB 'i:*' CROSS JOIN issues i ON i.id=substr(k.value,3) AND i.project=x.project
   WHERE x.algorithm='sentry-import-v1' AND ${importedIssueSql('i')} IS NULL GROUP BY i.id`).all<{ project: string; imported: string; issue: string }>();
  const actor = results.length ? await serviceActor(db, 'business-import') : undefined, time = Date.now();
  for (const { project, imported, issue } of results) {
    const when = `NOT EXISTS(SELECT 1 FROM audit WHERE project=? AND kind='import_known' AND json_extract(detail,'$.issue')=?) AND (SELECT count(*) FROM issues WHERE project=? AND id IN (?,?))=2`, args = [project, issue, project, issue, imported];
    await auditedBatch(db, [fact(db, project, 'import_continued', imported, issue, time, when, ...args), fact(db, project, 'import_known', issue, imported, time, when, ...args)],
      { actor: actor!, action: 'grouping.apply', subject: await auditSubject(db, 'issue', issue, project), projectLabel: await projectAuditLabel(db, project) });
  }
}
