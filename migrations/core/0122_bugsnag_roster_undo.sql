-- The separately approved roster can bind an imported project to live
-- members. Fence the very first undo transition, before any evidence is
-- reversed, including when approval and undo arrive concurrently.
CREATE TRIGGER spool_bugsnag_roster_blocks_undo
BEFORE UPDATE OF state ON ik_jobs
WHEN OLD.state='completed' AND NEW.state='undoing'
 AND EXISTS (
  SELECT 1 FROM ik_door_plans p
  JOIN ik_provenance r ON r.job_id=p.job_id AND r.target_kind='project' AND r.reversed=0
  JOIN spool_project_grants g ON g.project=r.target_id
  WHERE p.job_id=OLD.id AND (p.namespace='bugsnag' OR p.namespace GLOB 'bugsnag-org:*')
 )
BEGIN
 SELECT RAISE(ABORT,'bugsnag_roster_project_in_use');
END;
