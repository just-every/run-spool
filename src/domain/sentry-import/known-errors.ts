import { AnyMap } from '@jridgewell/trace-mapping';
import { auditedBatch } from '../audit/context';
import { auditSubject, projectAuditLabel, serviceActor } from '../audit/identity';
import type { Envelope } from '../privacy';
import { sourceMapFile } from '../source-map-path';
import { readMap } from '../source-map-payload';
import { liveKeys, vendored } from './known-keys';
import { keepsKnownErrors } from './native-identity';

// An error Sentry or Bugsnag already held gets one live issue here, which continues the
// imported one. Imported history stays on the imported issue, marked as such;
// the live issue starts from the decision people had made about it and counts
// only what this installation received.
const s = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);
export const knownAuditKinds = ['import_known', 'import_continued'];
// Compared without column affinity, so the (project,kind,issue) audit index finds the fact.
const linked = (kind: string, project: string, issue: string) => `(SELECT json_extract(link.detail,'$.known') FROM audit link
 WHERE link.project=${project} AND link.kind='${kind}' AND json_extract(link.detail,'$.issue')=+(${issue}) ORDER BY link.created DESC,link.rowid DESC LIMIT 1)`;
/** The imported issue this live issue continues. */
export const importedInSql = (project: string, issue: string) => linked('import_known', project, issue);
export const importedIssueSql = (issue = 'i') => importedInSql(issue + '.project', issue + '.id');
/** The live issue that continues this imported issue. */
export const continuedInSql = (project: string, issue: string) => linked('import_continued', project, issue);
export const continuedIssueSql = (issue = 'i') => continuedInSql(issue + '.project', issue + '.id');

export interface KnownError { imported: string; from: string; state: string; resolved: number | null; latest: number | null }

/** Where a held source map puts a live event: its in-app files and the lines around the failure. The
 * innermost in-app frame has to be a mapped one: a caller's line never stands for the line that failed. */
async function mappedPlace(db: D1Database, project: string, event: Envelope, diagnosis: any[]): Promise<{ files: string[]; lines: string[] } | undefined> {
  if (!diagnosis.some(row => row.status === 'mapped')) return undefined;
  const sent = event.sentry!.exceptions.at(-1)?.stacktrace?.frames ?? [];
  const inApp = (at: any) => sent.find(frame => (frame.abs_path ?? frame.filename) === at.file && frame.lineno === at.line && (frame.colno ?? 0) - 1 === at.column)?.in_app !== false;
  const app = diagnosis.filter(row => inApp(row.generated) && !(row.status === 'mapped' && vendored(row.original.file)));
  if (app[0]?.status !== 'mapped') return undefined;
  const frames = app.filter(row => row.status === 'mapped');
  const { original, artifactDigest } = frames[0];
  const artifact = await s(db, 'SELECT payload FROM artifacts WHERE project=? AND release=? AND build=? AND digest=? LIMIT 1', project, event.release, event.build, artifactDigest).first<{ payload: string }>();
  const map = artifact && new AnyMap(await readMap(artifact.payload)), source = map ? map.resolvedSources.findIndex(name => sourceMapFile(name ?? '') === original.file) : -1;
  const text = map?.sourcesContent?.[source]?.split('\n') ?? [];
  return { files: frames.map(row => row.original.file), lines: [-2, -1, 0].map(at => text[original.line + at] ?? '') };
}

/** Only an imported project's first capture of an issue asks. The same event's own group or fingerprint
 * decides before the same place in the source. When several imported issues match equally, the one people
 * would least like to miss decides, and then the one on the same line. The index holds every issue's keys, so no source record is read.
 * A fingerprint rule of this project can gather more than the known error, so by its place that error passes
 * on everything but having been ignored: the group would otherwise hide what nobody chose to hide. */
export async function knownError(db: D1Database, project: string, event: Envelope, issue: string, diagnosis: string): Promise<KnownError | null> {
  if (!event.sentry || !keepsKnownErrors(project) || await s(db, 'SELECT 1 FROM issues WHERE id=?', issue).first()) return null;
  const { groups, others, ruled } = liveKeys(project, event, await mappedPlace(db, project, event, JSON.parse(diagnosis)));
  const held = "json_extract(m.source,'$.known')", grouped = (from: number) => `EXISTS(SELECT 1 FROM json_each(?1) k WHERE k.key>=${from} AND instr(${held},k.value))`;
  const match = (place: string, heard: string) => s(db, `WITH matched AS (
    SELECT x.id imported,COALESCE(${continuedIssueSql('x')},x.id) held,m.source,
     CASE WHEN ${grouped(0)} OR substr(?2,1,2)='f:' THEN 0 ELSE 1 END rank,CASE WHEN ${grouped(1)} OR instr(${held},?2) THEN 0 ELSE 1 END line
    FROM sentry_import_targets m CROSS JOIN issues x ON x.id=m.id
    WHERE m.kind='issue' AND ${held}>'' AND (${grouped(0)} OR instr(${held},?2)) AND x.project=?3 AND x.algorithm='sentry-import-v1')
   SELECT f.imported,i.id "from",i.state,i.latest_release_seq latest,
    CASE WHEN i.state<>'resolved' THEN NULL WHEN i.id=f.imported THEN COALESCE((SELECT r.seq FROM releases r WHERE r.project=i.project AND r.name=json_extract(f.source,'$.resolution.release')),i.resolved_seq) ELSE i.resolved_seq END resolved
   FROM matched f JOIN issues i ON i.id=f.held AND i.project=?3${heard}
   ORDER BY f.rank,CASE i.state WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END,f.line,i.last_seen DESC,i.id LIMIT 1`, JSON.stringify(groups), place, project).first<KnownError>();
  for (const key of others.length ? others : groups.slice(0, 1)) {
    const known = await match(key, ruled && !key.startsWith('f:') ? " AND i.state<>'suppressed'" : '');
    if (known) return known;
  }
  return null;
}

const fact = (db: D1Database, project: string, kind: string, issue: string, known: string, time: number, when: string, ...args: unknown[]) =>
  s(db, `INSERT INTO audit(id,project,kind,detail,created) SELECT ?,?,'${kind}',json_object('issue',?,'known',?),? WHERE ${when}`, crypto.randomUUID(), project, issue, known, time, ...args);

/** Runs inside the admission batch, after the live issue's row and before its event. */
export function continueKnownError(db: D1Database, project: string, issue: string, known: KnownError, time: number): D1PreparedStatement[] {
  // An import undone since the match was read leaves nothing to continue.
  const fresh = 'EXISTS(SELECT 1 FROM issues i JOIN issues x ON x.id=? AND x.project=i.project WHERE i.id=? AND i.project=? AND i.revision=0 AND i.count=0)', { from, imported } = known, own = [imported, issue, project];
  return [
    fact(db, project, 'import_known', issue, imported, time, fresh, ...own),
    fact(db, project, 'import_continued', imported, issue, time, fresh, ...own),
    s(db, `INSERT INTO issue_resolutions(project,issue,mode,seen_without_release,updated,boundary_seq,observed_seq)
     SELECT i.project,?,COALESCE(z.mode,json_extract(m.source,'$.resolution.mode'),'current'),0,?,?,COALESCE(z.observed_seq,i.latest_release_seq,0)
     FROM issues i LEFT JOIN issue_resolutions z ON z.project=i.project AND z.issue=i.id LEFT JOIN sentry_import_targets m ON m.kind='issue' AND m.id=i.id
     WHERE i.id=? AND i.project=? AND i.state='resolved' AND ${fresh} ON CONFLICT(project,issue) DO NOTHING`, issue, time, known.resolved, from, project, ...own),
    // The recurrence point a restore would otherwise derive: this issue holds no event yet.
    s(db, `INSERT INTO issue_recurrence_boundaries(project,issue,boundary_seq,seen_at_resolution)
     SELECT project,issue,boundary_seq,0 FROM issue_resolutions WHERE project=? AND issue=? AND mode IN ('current','next','named') AND ${fresh} ON CONFLICT DO NOTHING`, project, issue, ...own),
    s(db, `INSERT INTO issue_suppressions(id,project,issue,mode,reason,deadline,occurrence_target,user_target,window_ms,forecast,started,state,ended,historical,observed_count)
     SELECT ?,project,?,mode,reason,deadline,occurrence_target,user_target,window_ms,forecast,started,state,ended,historical,observed_count
     FROM issue_suppressions WHERE project=? AND issue=? AND state='active' AND historical=0 AND ${fresh}`, crypto.randomUUID(), issue, project, from, ...own),
    s(db, `INSERT INTO issue_assignments(project,issue,label,updated) SELECT project,?,label,? FROM issue_assignments WHERE project=? AND issue=? AND ${fresh} ON CONFLICT DO NOTHING`, issue, time, project, from, ...own),
    s(db, `UPDATE issue_priorities SET manual=(SELECT p.manual FROM issue_priorities p WHERE p.project=? AND p.issue=?) WHERE project=? AND issue=? AND ${fresh}`, project, from, project, issue, ...own),
  ];
}

const linkBatch = 1000;
// An erasure deletes in several steps; a project being erased gets no new link and loses none here.
const erasing = (project: string) => `EXISTS(SELECT 1 FROM rer_erasure_operations o WHERE o.entity='project' AND o.phase<>'complete' AND json_extract(o.subject,'$.id')=${project})`;
/** After an import is applied or undone: an issue Sentry also received while both were
 * connected joins the live issue that already holds it, and a removed one leaves it. */
export async function linkLiveIssues(db: D1Database) {
  const stale = `kind IN ('import_known','import_continued') AND EXISTS(SELECT 1 FROM projects p WHERE p.id=audit.project AND (p.id GLOB 'sentry-*' OR p.id GLOB 'bugsnag-*') AND NOT ${erasing('p.id')})
   AND NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=json_extract(audit.detail,CASE audit.kind WHEN 'import_known' THEN '$.known' ELSE '$.issue' END))`;
  await db.prepare(`DELETE FROM audit WHERE ${stale}`).run();
  const { results } = await db.prepare(`SELECT x.project,x.id imported,i.id issue FROM issues x CROSS JOIN sentry_import_targets m ON m.kind='issue' AND m.id=x.id
   JOIN json_each(m.source,'$.known') k ON k.value GLOB 'i:*' CROSS JOIN issues i ON i.id=substr(k.value,3) AND i.project=x.project
   WHERE x.algorithm='sentry-import-v1' AND ${importedIssueSql('i')} IS NULL AND NOT ${erasing('x.project')} GROUP BY i.id ORDER BY x.project,i.id`).all<{ project: string; imported: string; issue: string }>();
  if (!results.length) return;
  const actor = await serviceActor(db, 'business-import'), time = Date.now();
  for (const project of new Set(results.map(row => row.project))) {
    const links = results.filter(row => row.project === project), subject = await auditSubject(db, 'project', project, project), projectLabel = await projectAuditLabel(db, project);
    // One batch holds many links: a long parallel run can have received hundreds of issues before the copy that names them.
    for (let at = 0; at < links.length; at += linkBatch) {
      const rows = JSON.stringify(links.slice(at, at + linkBatch).map(row => ({ ...row, ids: [crypto.randomUUID(), crypto.randomUUID()] })));
      // Both issues are found by id: a unary plus keeps the project from choosing a scan of all its issues.
      // The second insert follows the first, so a link another request made in between adds neither half.
      const link = (n: number, kind: string, own: string, other: string, open: string) => s(db, `INSERT INTO audit(id,project,kind,detail,created)
       SELECT json_extract(l.value,'$.ids[${n}]'),?1,'${kind}',json_object('issue',json_extract(l.value,'$.${own}'),'known',json_extract(l.value,'$.${other}')),?2 FROM json_each(?3) l
       WHERE EXISTS(SELECT 1 FROM issues i JOIN issues x ON x.id=json_extract(l.value,'$.imported') AND +x.project=?1 WHERE i.id=json_extract(l.value,'$.issue') AND +i.project=?1) AND NOT ${erasing('?1')} AND ${open}`, project, time, rows);
      await auditedBatch(db, [
        link(0, 'import_continued', 'imported', 'issue', "NOT EXISTS(SELECT 1 FROM audit a WHERE a.project=?1 AND a.kind='import_known' AND json_extract(a.detail,'$.issue')=json_extract(l.value,'$.issue'))"),
        link(1, 'import_known', 'issue', 'imported', "EXISTS(SELECT 1 FROM audit a WHERE a.id=json_extract(l.value,'$.ids[0]'))"),
      ], { actor, action: 'grouping.apply', subject, projectLabel });
    }
  }
}
