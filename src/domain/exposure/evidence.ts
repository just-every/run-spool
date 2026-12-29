import { groupingChangedSql, LOSS_REASONS, observedEventsSql } from '../repairs/evidence';
import { EXPOSURE_DISCARDED, EXPOSURE_LOSS } from './report';

export type Deployment = { release: string; sequence: number; environment: string; at: number };

const lossReasons = [...LOSS_REASONS, ...EXPOSURE_LOSS];
const sample = (kind: 'older' | 'recurrence' | 'conflict') => `(SELECT json_group_array(json_object(
 'id',id,'occurrence',occurrence,'release',release,'build',build,'received',received,'reportedAt',reported_at))
 FROM (SELECT * FROM arrivals WHERE kind='${kind}' ORDER BY received,id LIMIT 10))`;

// Read a single snapshot. A late flow report can complete an older release's
// denominator. It can support a failure only for the same client and build on
// that release, with the error already received before the manifest boundary.
// Collapse to clients after matching, even when a client ran several builds.
export function exposureEvidence(db: D1Database, project: string, issue: string, flow: string, deployed: Deployment, proposed: number, now: number) {
 const { release, sequence, environment, at } = deployed;
 const minute = Math.floor(at / 60000) * 60000;
 return db.prepare(`WITH selected(project,issue,created,deployed_release,environment,observed,deployed_at,seq,flow) AS (VALUES(?,?,?,?,?,?,?,?,?)),
  observed AS MATERIALIZED (${observedEventsSql('exposure')}),
  prior AS MATERIALIZED (SELECT DISTINCT client,release,build FROM observed WHERE NOT since_deploy AND kind='older' AND client IS NOT NULL),
  cohort AS MATERIALIZED (SELECT DISTINCT client FROM prior),
  arrivals AS MATERIALIZED (SELECT * FROM observed WHERE since_deploy),
  reports AS MATERIALIZED (
   SELECT x.client,x.release,r.build,x.flow,x.capture,x.first,x.last,x.reports,
    r.seq>=s.seq repaired,x.last>=s.deployed_at active,x.first>=s.deployed_at recent
   FROM selected s JOIN exposures x ON x.project=s.project AND x.environment=s.environment
   JOIN releases r ON r.project=x.project AND r.name=x.release
   WHERE x.flow IN ('',s.flow) AND x.last<=s.observed
  ),
  baseline AS (
   SELECT x.client,MIN(x.first) first,MIN(x.recent) late,MAX(p.client IS NOT NULL) failed
   FROM reports x LEFT JOIN prior p ON p.client=x.client AND p.release=x.release AND p.build=x.build
   WHERE x.flow<>'' AND NOT x.repaired GROUP BY x.client
  ),
  fixed AS MATERIALIZED (
   SELECT client,MIN(capture) capture,MAX(last) last FROM reports WHERE flow<>'' AND repaired AND active GROUP BY client
  ),
  -- Every report records a session, even if it names no flows. Compare
  -- receipt times across releases. A tie across the boundary has no winner.
  session_times AS (
   SELECT client,MAX(last) last,MAX(last) FILTER (WHERE repaired) fixed_at,
    MAX(last) FILTER (WHERE NOT repaired) older_at,
    -- An aggregate spanning deployment proves only its last receipt was after it.
    SUM(CASE WHEN recent THEN reports ELSE 1 END) FILTER (WHERE repaired) traffic,
    SUM(MAX(0,reports-2)) FILTER (WHERE repaired AND NOT recent) unplaced
   FROM reports WHERE flow='' AND active GROUP BY client
  ),
  latest AS MATERIALIZED (
   SELECT *,CASE WHEN fixed_at=older_at THEN 'tied'
    WHEN older_at IS NULL OR fixed_at>older_at THEN 'fixed' ELSE 'older' END side
   FROM session_times
  ),
  sessions AS (
   SELECT COUNT(*) total,COUNT(fixed_at) tried,MAX(last) last_session,
    COUNT(*) FILTER (WHERE side='fixed') latest_fixed,COUNT(*) FILTER (WHERE side='tied') tied,
    COALESCE(SUM(traffic),0) traffic,COALESCE(SUM(unplaced),0) unplaced
   FROM latest
  ),
  coverage AS (
   SELECT COUNT(*) affected,COUNT(f.client) affected_exposed,COUNT(*) FILTER (WHERE f.capture=1) reached,
    COUNT(l.client) reporting,COUNT(l.fixed_at) affected_tried,MAX(l.last) last_affected_session,
    COUNT(*) FILTER (WHERE l.side='fixed') affected_fixed,COUNT(*) FILTER (WHERE l.side='tied') affected_tied,
    COUNT(l.client) FILTER (WHERE f.capture=1) reached_reporting,
    COUNT(*) FILTER (WHERE f.capture=1 AND l.side='fixed') reached_fixed,
    COUNT(*) FILTER (WHERE f.capture=1 AND l.side='tied') reached_tied
   FROM cohort c LEFT JOIN latest l USING(client) LEFT JOIN fixed f USING(client)
  ),
  losses AS (
   SELECT reason,SUM(count) count FROM outcomes WHERE project=? AND window<=?
    AND (reason IN (${lossReasons.map(() => '?').join(',')}) OR reason GLOB 'client_discarded:error:*')
    AND (window>=? OR (reason IN (${EXPOSURE_DISCARDED.map(() => '?').join(',')})
     AND window>=(SELECT CAST(MIN(first)/60000 AS INTEGER)*60000 FROM baseline)))
   GROUP BY reason ORDER BY reason
  )
  SELECT sessions.*,coverage.*,
   ${groupingChangedSql} grouping_changed,
   EXISTS(SELECT 1 FROM audit WHERE project=r.project AND kind='retention_gap'
    AND json_extract(detail,'$.removed')>0 AND json_extract(detail,'$.cutoff')>r.deployed_at) retention_gap,
   (SELECT COUNT(*) FROM observed WHERE NOT since_deploy AND client IS NULL) unattributed,
   (SELECT COUNT(*) FROM observed WHERE NOT since_deploy AND kind='recurrence') early,
   (SELECT COUNT(*) FROM baseline) baseline,
   (SELECT COUNT(*) FROM baseline WHERE late) late,
   (SELECT COUNT(*) FROM baseline WHERE failed) failed,
   (SELECT COUNT(*) FROM fixed) exposed,
   (SELECT MAX(last) FROM fixed WHERE capture=1) last_captured,
   (SELECT COUNT(*) FROM fixed WHERE capture=1) capturing,
   (SELECT COUNT(*) FROM arrivals WHERE kind='missing') missing,
   (SELECT COUNT(*) FROM arrivals WHERE kind='uncertain') uncertain,
   (SELECT COUNT(*) FROM arrivals WHERE kind='conflict') conflicts,${sample('conflict')} conflict_sample,
   (SELECT COUNT(*) FROM arrivals WHERE kind='older') older,${sample('older')} older_sample,
   (SELECT COUNT(*) FROM arrivals WHERE kind='recurrence') recurrences,${sample('recurrence')} recurrence_sample,
   (SELECT COUNT(DISTINCT client) FROM arrivals WHERE kind='recurrence') recurring_users,
   (SELECT COUNT(DISTINCT client) FROM arrivals JOIN cohort USING(client) WHERE kind='recurrence') recurring_affected,
   (SELECT json_group_array(json_object('reason',reason,'count',count)) FROM losses) loss
  FROM sessions CROSS JOIN coverage CROSS JOIN selected r`).bind(project, issue, proposed, release, environment, now, at, sequence, flow,
   project, now, ...lossReasons, minute, ...EXPOSURE_DISCARDED).first<ExposureEvidence>();
}

type ExposureEvidence = {
 total: number; tried: number; traffic: number; unplaced: number;
 latest_fixed: number; tied: number; last_session: number | null;
 affected_exposed: number; reporting: number; affected_tried: number; affected_fixed: number; affected_tied: number; last_affected_session: number | null;
 reached_reporting: number; reached_fixed: number; reached_tied: number;
 affected: number; unattributed: number; early: number;
 baseline: number; late: number; failed: number; exposed: number; capturing: number; reached: number;
 missing: number; uncertain: number; older: number; older_sample: string;
 conflicts: number; conflict_sample: string;
 recurrences: number; recurrence_sample: string; recurring_users: number; recurring_affected: number;
 last_captured: number | null; grouping_changed: number; retention_gap: number; loss: string;
};
