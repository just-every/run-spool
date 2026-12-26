import { REPAIR_FACTS } from './input';

type Reporter = 'agent' | 'person' | 'unknown';
type Report = { fact: string | null; checkId: string | null; created: number; reporter: Reporter };

// Each timestamp on the repair is the current value of a replaceable fact.
// Match its audit entry by repair, fact and time, preferring the last revision
// if two writes shared a millisecond. Checks have their own immutable IDs.
// Older local records may have an actor link. Those links never travel in an
// archive, so absence of both sources must not imply the original recorder.
export async function repairReporters(db: D1Database, repair: any, checks: { id: string; recorded: number }[]) {
 const times = [...new Set([...checks.map(check => check.recorded), ...REPAIR_FACTS.map(fact => repair[fact])])].filter(time => time != null);
 const reports = times.length ? (await db.prepare(`
  SELECT json_extract(a.detail,'$.fact') fact, json_extract(a.detail,'$.check') checkId, a.created,
   COALESCE(json_extract(a.detail,'$.reportedBy'),actor.kind) reporter
  FROM audit a LEFT JOIN spool_native_audit_actors actor ON actor.audit_id=a.id AND actor.project=a.project
  WHERE a.project=? AND a.kind IN ('repair_fact','repair_check_recorded')
   AND a.created IN (${times.map(() => '?').join(',')})
   AND json_extract(a.detail,'$.repair')=? AND json_extract(a.detail,'$.revision')<=?
  ORDER BY json_extract(a.detail,'$.revision') DESC
 `).bind(repair.project, ...times, repair.id, repair.revision).all<Report>()).results : [];
 function reporter(report: Report | undefined): Reporter {
  return report?.reporter === 'agent' || report?.reporter === 'person' ? report.reporter : 'unknown';
 }
 return {
  checks: checks.map(check => ({ ...check, reportedBy: reporter(reports.find(r => r.checkId === check.id && r.created === check.recorded)) })),
  facts: Object.fromEntries(REPAIR_FACTS.filter(fact => repair[fact] != null).map(fact =>
   [fact, reporter(reports.find(r => r.fact === fact && r.created === repair[fact]))])),
 };
}
