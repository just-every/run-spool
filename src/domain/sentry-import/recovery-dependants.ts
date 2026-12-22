import { importedPrioritySql, importedSuppression } from './issue-decision';
import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';

// The project fence covers whole-project deletion. A catch-up can also remove
// an issue or event from a project that predates this job. Native FK cascades
// and delete triggers on those individual rows must respect the same boundary.
const issueDependants = [
 'issue_comments', 'issue_subscriptions', 'issue_suppressions', 'issue_recurrence_boundaries',
 'issue_assignments', 'issue_resolutions', 'repairs', 'reproducers', 'fix_workflows', 'grouping_routes', 'alerts',
].map(table => `EXISTS(SELECT 1 FROM ${table} child WHERE child.issue=i.id${table==='issue_suppressions'?` AND child.id<>'${importedSuppression('')}'||i.id`:''})`);

export function recoveryDependants(jobId:string): D1Sql {
 return {sql:`NOT EXISTS(
  WITH remaining AS MATERIALIZED (
   SELECT target_kind AS kind,target_id AS id,json_extract(record_json,'$.before.value.native.issue') AS prior_issue,
    coalesce(json_type(record_json,'$.before'),'null')='null' AS created
   FROM ik_provenance WHERE destination='spool-owner' AND job_id=? AND reversed=0
    AND target_kind IN ('issue','event','release')
  ), removed_events AS MATERIALIZED (
   SELECT json_extract(id,'$[0]') AS project,json_extract(id,'$[1]') AS event
   FROM remaining WHERE kind='event' AND created
  ), removed_releases AS MATERIALIZED (
   SELECT json_extract(id,'$[0]') AS project,json_extract(id,'$[1]') AS release
   FROM remaining WHERE kind='release' AND created
  )
  SELECT 1 FROM remaining i WHERE i.kind='issue' AND i.created AND (
   ${issueDependants.join(' OR ')}
   OR EXISTS(SELECT 1 FROM event_grouping child WHERE child.original_issue=i.id)
   OR EXISTS(SELECT 1 FROM events e WHERE e.issue=i.id AND NOT EXISTS(
    SELECT 1 FROM remaining own WHERE own.kind='event' AND own.id=json_array(e.project,e.id)
     AND (own.created OR own.prior_issue<>i.id)))
   OR EXISTS(SELECT 1 FROM issue_priorities child WHERE child.issue=i.id AND child.manual IS NOT ${importedPrioritySql('i.id')})
   OR EXISTS(SELECT 1 FROM issue_activity child WHERE child.issue=i.id
    AND NOT (child.kind='state' AND child.actor_kind='service'))
   OR EXISTS(SELECT 1 FROM follow_up_alert_work child WHERE child.issue=i.id)
   OR EXISTS(SELECT 1 FROM issue_short_ids s WHERE (s.assigned=i.id OR s.issue=i.id) AND
    (s.assigned<>s.issue OR EXISTS(SELECT 1 FROM issue_short_id_moves m WHERE m.short_id=s.short_id)))
  )
  UNION ALL
  SELECT 1 FROM removed_events e WHERE
   EXISTS(SELECT 1 FROM feedback f WHERE f.project=e.project AND f.event_id=e.event AND f.occurrence IS NOT NULL)
   OR EXISTS(SELECT 1 FROM event_grouping g WHERE g.project=e.project AND g.event=e.event)
   OR EXISTS(SELECT 1 FROM event_suppressions s WHERE s.project=e.project AND s.event=e.event)
   OR EXISTS(SELECT 1 FROM event_identities t WHERE t.project=e.project AND t.event=e.event)
  UNION ALL
  SELECT 1 FROM removed_releases r WHERE
   EXISTS(SELECT 1 FROM deployment_runs d WHERE d.project=r.project AND d.release=r.release)
   OR EXISTS(SELECT 1 FROM deployment_manifests d WHERE d.project=r.project AND d.release=r.release)
   OR EXISTS(SELECT 1 FROM exposures x WHERE x.project=r.project AND x.release=r.release)
 )`,params:[jobId]};
}
