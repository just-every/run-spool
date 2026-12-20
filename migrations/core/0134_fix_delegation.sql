-- Local authority only. A separate proof reference lets receipts name a
-- decision without exporting a live proof. Revocation never deletes a decision.
CREATE TABLE fix_delegations (
 id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE,
 project TEXT NOT NULL REFERENCES projects(id), workflow TEXT NOT NULL,
 person TEXT NOT NULL, name TEXT NOT NULL,
 subject TEXT NOT NULL, sponsor TEXT NOT NULL, agent TEXT NOT NULL, client TEXT NOT NULL, consent TEXT NOT NULL,
 business TEXT NOT NULL, installation TEXT NOT NULL, issuer TEXT NOT NULL,
 connection TEXT NOT NULL, repository TEXT NOT NULL, base TEXT NOT NULL,
 created INTEGER NOT NULL, revoked INTEGER, revoked_by TEXT,
 CHECK((revoked IS NULL)=(revoked_by IS NULL))
);
CREATE UNIQUE INDEX fix_delegations_live ON fix_delegations(project,repository,base,agent,sponsor,client,consent)
 WHERE revoked IS NULL;
CREATE TRIGGER fix_delegations_insert BEFORE INSERT ON fix_delegations
 WHEN EXISTS(SELECT 1 FROM rer_portability_state WHERE import_job IS NOT NULL)
 OR EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase='deleting' AND (entity='installation-owner' OR (entity='project' AND json_extract(subject,'$.id')=NEW.project)))
 BEGIN SELECT RAISE(ABORT,'fix_authority_fenced'); END;
CREATE TRIGGER fix_delegations_update BEFORE UPDATE ON fix_delegations
 WHEN NOT EXISTS(SELECT 1 FROM rer_erasure_guard) AND (
 EXISTS(SELECT 1 FROM rer_portability_state WHERE import_job IS NOT NULL)
 OR EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase='deleting' AND (entity='installation-owner' OR (entity='project' AND json_extract(subject,'$.id')=NEW.project))))
 BEGIN SELECT RAISE(ABORT,'fix_authority_fenced'); END;

-- Expiry, including expiry of a lease, is never evidence of completion.
-- A merge may have been recorded just before checks or cleanup lost a reply.
CREATE VIEW fix_workflow_activity AS
 SELECT f.id,f.project,f.issue,f.proposed,CASE
 WHEN EXISTS(SELECT 1 FROM restored_work h WHERE h.project=f.project AND h.kind='fix' AND h.record=f.id) THEN 'history'
 WHEN EXISTS(SELECT 1 FROM follow_up_fix_steps s WHERE s.workflow=f.id AND s.state='uncertain')
 OR EXISTS(SELECT 1 FROM follow_up_attention a WHERE a.project=f.project AND a.source='fix' AND a.source_id=f.id AND a.state='uncertain')
 OR EXISTS(SELECT 1 FROM fix_leases l WHERE l.workflow=f.id AND l.until<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) THEN 'uncertain'
 WHEN EXISTS(SELECT 1 FROM fix_leases l WHERE l.workflow=f.id)
 OR EXISTS(SELECT 1 FROM follow_up_fix_steps s WHERE s.workflow=f.id AND s.state='running') THEN 'running'
 WHEN f.merged IS NOT NULL THEN 'history'
 ELSE 'pending' END AS activity
 FROM fix_workflows f;
DROP TRIGGER fix_workflow_capacity;
CREATE TRIGGER fix_workflow_capacity BEFORE INSERT ON fix_workflows
 WHEN NEW.merged IS NULL AND NOT EXISTS(SELECT 1 FROM rer_portability_state WHERE import_job IS NOT NULL)
 AND (SELECT COUNT(*) FROM fix_workflow_activity WHERE project=NEW.project AND issue=NEW.issue AND activity<>'history')>=10
 BEGIN SELECT RAISE(ABORT,'fix_workflow_budget'); END;
-- Reopening a completed workflow for checks also reserves a slot until
-- its outcome is known. Concurrent inserts and re-entries share the fence.
CREATE TRIGGER fix_history_lease BEFORE INSERT ON fix_leases
 WHEN EXISTS(SELECT 1 FROM fix_workflow_activity f WHERE f.id=NEW.workflow AND f.activity='history'
 AND (SELECT COUNT(*) FROM fix_workflow_activity a WHERE a.project=f.project AND a.issue=f.issue AND a.activity<>'history')>=10)
 BEGIN SELECT RAISE(ABORT,'fix_workflow_budget'); END;
