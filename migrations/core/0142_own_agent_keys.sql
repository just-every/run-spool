-- An owner's own agent keys share the installer grant table. Each is an agent of
-- its own, own:<id>, and belongs to no project: only installer rows are bound to
-- one. Every check on an installer row stays as 0129 made it.
DROP TRIGGER spool_installer_bind_triage;
CREATE TRIGGER spool_installer_bind_triage AFTER INSERT ON agent_door_installer_grants WHEN NEW.agent NOT GLOB 'own:*' BEGIN
 SELECT CASE WHEN NEW.job <> 'issue-triage' OR json_array_length(NEW.scopes) <> 3
  OR (SELECT COUNT(DISTINCT value) FROM json_each(NEW.scopes) WHERE value IN ('spool:evidence','spool:issues','spool:propose')) <> 3
 THEN RAISE(ABORT,'installer_scopes_required') END;

 DELETE FROM spool_installer_request_receipts WHERE expires<=unixepoch()
  AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase='deleting');
 SELECT CASE WHEN EXISTS(SELECT 1 FROM spool_installer_request_receipts r JOIN spool_installer_issue_target t
  ON t.request_digest=r.digest) THEN RAISE(ABORT,'grant_request_replayed') END;
 INSERT INTO spool_installer_request_receipts(digest,expires)
 SELECT request_digest,request_expires FROM spool_installer_issue_target WHERE singleton=1;

 INSERT INTO spool_installer_grant_bindings(id,project,sponsor,sponsor_version,installation,issuer,origin,signing_key,source_commit,release_version)
 SELECT NEW.id,p.id,o.id,o.version,t.installation,t.issuer,t.origin,k.value,t.source_commit,t.release_version
 FROM spool_installer_issue_target t JOIN projects p ON p.id=t.project
 JOIN json_each(t.key_ring) k ON k.key=NEW.kid
 JOIN oa_bootstrap b ON b.singleton=1 AND b.claim_id=NEW.sponsor
 JOIN oa_operators o ON o.id=b.claim_id AND o.role='owner' AND o.status='active'
 WHERE t.singleton=1 AND t.request_expires>((julianday('now')-2440587.5)*86400)
 AND NOT EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=1)
 AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase='deleting' AND
  (entity='installation-owner' OR (entity='project' AND json_extract(subject,'$.id')=p.id)))
 AND NOT EXISTS(SELECT 1 FROM agent_door_state s WHERE id=1 AND (local_paused=1 OR json_extract(s.envelope,'$.paused')=1
  OR EXISTS(SELECT 1 FROM json_each(s.envelope,'$.revoked.agents') WHERE value=NEW.agent)));
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'installer_target_unavailable') END;

 -- A native listing and revocation handle. Its identifier cannot be a SHA-256
 -- digest, including on older Workers that only know ordinary project keys.
 INSERT INTO credentials(hash,project,kind,created,minted_by,minted_version,name)
 SELECT 'installer:'||id,project,'agent',NEW.issued_at,sponsor,sponsor_version,NEW.agent_name
 FROM spool_installer_grant_bindings WHERE id=NEW.id;
 INSERT INTO agent_door_agents(id,name,specialist,sponsor,sponsor_name)
 SELECT NEW.agent,NEW.agent_name,'triage engineer',o.id,o.display_name FROM oa_operators o WHERE o.id=NEW.sponsor
 ON CONFLICT(id) DO NOTHING;
END;

-- A key outlives the session that made it, so it is written only for the active
-- owner, and never while that owner's records are being erased.
CREATE TRIGGER spool_own_key_owner BEFORE INSERT ON agent_door_installer_grants
 WHEN NEW.agent GLOB 'own:*' AND (NEW.agent IS NOT 'own:'||NEW.id OR NEW.job NOT IN ('look','work')
 OR NOT EXISTS(SELECT 1 FROM oa_operators WHERE id=NEW.sponsor AND role='owner' AND status='active')
 OR EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase='deleting' AND entity='installation-owner'))
 BEGIN SELECT RAISE(ABORT,'own_key_owner_required'); END;
