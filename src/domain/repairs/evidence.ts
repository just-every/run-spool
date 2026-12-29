import { releaseComparisonSql } from '../releases/order';
import { correctionMembership, originalMembership } from '../operators/provenance';

export const LOSS_REASONS = ['unauthorized', 'invalid', 'oversized', 'rejected', 'rate_limited','key_rate_limited', 'budget', 'storage_failure', 'unregistered_release_or_build', 'missing_release_register_required'];
const EVIDENCE_LIMIT = 10;
const columns = 'id,project,issue,created,deployed_release';
export type RepairObservationInput = {
 id: string;
 project: string;
 issue: string;
 created: number;
 deployed_release: string | null;
 exercised: number | null;
};
export type RepairEvidenceRow = {
 id: string;
 name: string;
 seq: number;
 build: string;
 registered: number;
 recurrence_count: number;
 recurrence_events: string;
 older_count: number;
 older_events: string;
 conflict_count: number;
 conflict_events?: string;
 missing_release_count: number;
 uncertain_order_count: number;
 release_events: number;
 map_stored: number;
 loss: string;
 retention_gap: number;
 grouping_changed: number;
};

function eventEvidence(name: 'recurrence' | 'older' | 'conflict', live: boolean) {
 const matching = `FROM observed e WHERE e.repair=r.id AND e.kind='${name}'`;
 const count = `(SELECT COUNT(*) ${matching}) AS ${name}_count`;
 // Stored proposal snapshots have a fixed archive shape. Only live reads
 // carry the additional occurrence details. Both use the same verdict.
 if (!live && name === 'conflict') return count;
 const details = live ? ",'issue',issue,'occurrence',occurrence,'build',build,'reportedAt',reported_at" : '';
 return `${count},
  (SELECT json_group_array(json_object('id',id,'release',release,'sequence',release_seq,'received',received${details}))
   FROM (SELECT * ${matching} ORDER BY e.received,e.id LIMIT ${EVIDENCE_LIMIT})) AS ${name}_events`;
}

// A regression proves order only for the release boundary it crossed. Match
// the exact occurrence to the last resolution before its alert, rejecting ties.
// Later triage can replace issue_resolutions, but the activity is historical.
const crossedRepairBoundary = `EXISTS(
 SELECT 1 FROM alerts a JOIN issue_activity z ON z.project=a.project AND z.issue=a.issue
 WHERE a.project=r.project AND a.issue=r.issue AND a.kind='regression'
  AND json_extract(a.payload,'$.trigger.event')=e.id
  AND json_extract(a.payload,'$.trigger.occurrence')=e.occurrence
  AND z.kind='resolution' AND z.created<a.created
  AND json_extract(z.detail,'$.mode') IN ('current','named','next')
  AND json_extract(z.detail,'$.release')=l.name
  AND NOT EXISTS(SELECT 1 FROM issue_activity other
   WHERE other.project=z.project AND other.issue=z.issue AND other.kind='resolution'
    AND other.created BETWEEN z.created AND a.created AND other.id<>z.id))`;

export const groupingChangedSql = `(EXISTS(SELECT 1 FROM grouping_corrections c,json_each(c.plan,'$.moves') m WHERE c.project=r.project AND c.state IN ('applied','undone')
     AND r.issue IN (json_extract(m.value,'$.from'),json_extract(m.value,'$.to')))
    OR EXISTS(SELECT 1 FROM audit WHERE project=r.project AND kind='grouping_rules_changed' AND created>=r.created))`;

// Both reports classify the same release boundary at capture. Repairs observe
// every environment from registration. Exposure also needs earlier occurrences
// for its baseline, restricted to the environment in the deployment manifest.
export function observedEventsSql(scope: 'repair' | 'exposure') {
 const exposure = scope === 'exposure';
 // Policy edits apply to future captures. The audit dates the first change
 // away from the default but stores only digests of subsequent rules.
 const firstSeen = `(${releaseComparisonSql('captured', 'l', "'first_seen'")})`;
 const semver = `(${releaseComparisonSql('captured', 'l', "'semver'")})`;
 const registered = '(e.release_seq>l.seq)';
 const order = "COALESCE(json_extract(p.policy,'$.order'),'sentry')";
 // Match the TEXT affinity of exposures.client so SQLite can look up the
 // complete (client, release, build) key even when one build has many clients.
 const client = "CAST(json_extract(e.payload,'$.client') AS TEXT)";
 const window = exposure
  ? `${client} client,e.received>=r.deployed_at since_deploy,r.deployed_at window_start`
  : 'r.id repair,l.created window_start';
 // Keep the release rule and receipt window intact. A conflicting device
 // clock cannot prove a new failure or a clean window. In particular a
 // buffered event may introduce its release after the fix was registered.
 return `SELECT classified.*, CASE WHEN release_kind='recurrence' AND received>=window_start
    AND (reported_at<window_start OR reported_at>received) THEN 'conflict' ELSE release_kind END kind
   FROM (SELECT e.id,e.issue,e.occurrence,e.release,e.release_seq,e.build,e.received,
    json_extract(e.payload,'$.sentry.reportedAt') reported_at,${window},
    CASE WHEN e.release='' THEN 'missing'
     WHEN e.release_seq=l.seq THEN 'recurrence'
     WHEN json_extract(e.payload,'$.sentry') IS NULL THEN CASE WHEN ${registered} THEN 'recurrence' ELSE 'older' END
     WHEN p.updated>e.received AND (p.revision=1 OR EXISTS(
      SELECT 1 FROM audit first WHERE first.project=r.project AND first.kind='release_policy_changed'
       AND json_extract(first.detail,'$.revision')=1 AND first.created>e.received))
      THEN CASE WHEN ${firstSeen} THEN 'recurrence' ELSE 'older' END
     WHEN p.updated>=e.received AND (${registered}<>${firstSeen} OR ${registered}<>${semver})
      THEN CASE WHEN ${crossedRepairBoundary} THEN 'recurrence' ELSE 'uncertain' END
     WHEN ${releaseComparisonSql('captured', 'l', order)} THEN 'recurrence'
     ELSE 'older' END release_kind
   FROM selected r JOIN releases l ON l.project=r.project AND l.name=r.deployed_release
   JOIN events e ON e.project=r.project AND e.historical=0 AND ${exposure ? 'e.environment=r.environment AND e.received<=r.observed' : 'e.received>=l.created'}
   LEFT JOIN releases captured ON captured.project=e.project AND captured.name=e.release
   LEFT JOIN release_policies p ON p.project=r.project
   WHERE e.issue=r.issue OR ${originalMembership('e', 'r.issue')} OR ${correctionMembership('e', 'r.issue', 'r.created')}) classified`;
}

function evidence(db: D1Database, live: boolean, selection: string, ...bindings: (string | number | null)[]) {
 const minute = 'CAST(l.created/60000.0 AS INTEGER)*60000';
 return db.prepare(`WITH selected(${columns}) AS (${selection}), observed AS MATERIALIZED (${observedEventsSql('repair')})
  SELECT r.id,l.name,l.seq,l.build,l.created AS registered,
   ${eventEvidence('recurrence', live)},
   ${eventEvidence('older', live)},
   ${eventEvidence('conflict', live)},
   (SELECT COUNT(*) FROM observed WHERE repair=r.id AND kind='missing') AS missing_release_count,
   (SELECT COUNT(*) FROM observed WHERE repair=r.id AND kind='uncertain') AS uncertain_order_count,
   (SELECT COUNT(*) FROM events WHERE project=r.project AND release=l.name AND historical=0) AS release_events,
   EXISTS(SELECT 1 FROM artifacts WHERE project=r.project AND release=l.name AND build=l.build) AS map_stored,
   (SELECT json_group_array(json_object('reason',reason,'count',count)) FROM (
    SELECT reason,SUM(count) AS count FROM outcomes WHERE project=r.project
     AND window>=${minute}-CASE WHEN l.created<${minute} THEN 60000 ELSE 0 END
     AND (reason IN (${LOSS_REASONS.map(() => '?').join(',')}) OR reason GLOB 'client_discarded:error:*')
    GROUP BY reason ORDER BY reason)) AS loss,
   EXISTS(SELECT 1 FROM audit WHERE project=r.project AND kind='retention_gap' AND json_extract(detail,'$.cutoff')>l.created) AS retention_gap,
   ${groupingChangedSql} AS grouping_changed
  FROM selected r JOIN releases l ON l.project=r.project AND l.name=r.deployed_release`).bind(...bindings, ...LOSS_REASONS);
}

export function repairEvidence(db: D1Database, repair: RepairObservationInput) {
 return evidence(db, true, 'VALUES (?,?,?,?,?)', repair.id, repair.project, repair.issue, repair.created, repair.deployed_release);
}

export function proposalRepairReads(db: D1Database, project: string, issueIds: string) {
 const scope = 'FROM repairs WHERE project=? AND issue IN (SELECT value FROM json_each(?))';
 return [
  db.prepare(`SELECT ${columns},exercised ${scope} ORDER BY created,id`).bind(project, issueIds),
  evidence(db, false, `SELECT ${columns} ${scope}`, project, issueIds),
  db.prepare(`SELECT created,kind FROM audit WHERE project=? AND kind IN ('grouping_applied','grouping_undone')
   AND created >= (SELECT MIN(created) ${scope}) ORDER BY created,id`).bind(project, project, issueIds),
 ];
}
