-- A reviewed installation roster belongs to one source organization.
CREATE TABLE ik_bugsnag_organizations (
 organization TEXT PRIMARY KEY REFERENCES spool_organizations(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL
);

DROP TRIGGER spool_bugsnag_roster_blocks_undo;
CREATE TRIGGER spool_bugsnag_roster_blocks_undo
BEFORE UPDATE OF state ON ik_jobs
WHEN OLD.state='completed' AND NEW.state='undoing'
 AND EXISTS (
  SELECT 1 FROM ik_door_plans p
  JOIN ik_provenance r ON r.job_id=p.job_id AND r.target_kind='project' AND r.reversed=0
  WHERE (EXISTS(SELECT 1 FROM spool_project_grants WHERE project=r.target_id)
   OR EXISTS(SELECT 1 FROM spool_service_scopes WHERE project=r.target_id))
   AND p.job_id=OLD.id AND (p.namespace='bugsnag' OR p.namespace GLOB 'bugsnag-org:*')
 )
BEGIN
 SELECT RAISE(ABORT,'bugsnag_roster_project_in_use');
END;
