-- Base agent-door installer grants. Only the signed request receiver writes these.
CREATE TABLE agent_door_installer_grants (
 id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, request_jti TEXT NOT NULL UNIQUE, kid TEXT NOT NULL,
 agent TEXT NOT NULL, agent_name TEXT NOT NULL, job TEXT NOT NULL, scopes TEXT NOT NULL, sponsor TEXT NOT NULL,
 issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER, revoked_by TEXT, revoked_person TEXT
);
CREATE INDEX agent_door_installer_grants_agent ON agent_door_installer_grants(agent,job);

-- Exists only in the D1 batch containing the signed insert. Each concurrent
-- request binds its own grant to its deployment's native project and key.
CREATE TABLE spool_installer_issue_target (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), project TEXT NOT NULL, installation TEXT NOT NULL,
 issuer TEXT NOT NULL, origin TEXT NOT NULL, key_ring TEXT NOT NULL, source_commit TEXT NOT NULL,
 release_version TEXT NOT NULL, request_expires INTEGER NOT NULL, request_digest TEXT NOT NULL
);
-- Preserve the remaining signed-request replay window after exact project erasure.
-- No native identities or identifiers are retained in these short-lived receipts.
CREATE TABLE spool_installer_request_receipts (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);

CREATE TABLE spool_installer_grant_bindings (
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), sponsor TEXT NOT NULL REFERENCES oa_operators(id),
 sponsor_version INTEGER NOT NULL, installation TEXT NOT NULL, issuer TEXT NOT NULL, origin TEXT NOT NULL,
 signing_key TEXT NOT NULL, source_commit TEXT NOT NULL, release_version TEXT NOT NULL
);
CREATE INDEX spool_installer_bindings_project ON spool_installer_grant_bindings(project);
CREATE INDEX spool_installer_bindings_sponsor ON spool_installer_grant_bindings(sponsor);

CREATE TRIGGER spool_installer_bind_triage AFTER INSERT ON agent_door_installer_grants BEGIN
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

CREATE TRIGGER spool_installer_base_ended AFTER UPDATE OF revoked_at ON agent_door_installer_grants
 WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL BEGIN
 UPDATE credentials SET revoked=NEW.revoked_at WHERE hash='installer:'||NEW.id AND revoked IS NULL;
END;
CREATE TRIGGER spool_installer_native_ended AFTER UPDATE OF revoked ON credentials
 WHEN OLD.revoked IS NULL AND NEW.revoked IS NOT NULL AND OLD.hash LIKE 'installer:%' BEGIN
 UPDATE agent_door_installer_grants SET revoked_at=NEW.revoked,revoked_by='owner'
 WHERE id=substr(OLD.hash,11) AND revoked_at IS NULL;
END;
CREATE TRIGGER spool_installer_agent_ended AFTER UPDATE OF revoked ON agent_door_agents
 WHEN OLD.revoked=0 AND NEW.revoked=1 BEGIN
 UPDATE agent_door_installer_grants SET revoked_at=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER),revoked_by='owner'
 WHERE agent=OLD.id AND revoked_at IS NULL;
END;
CREATE TRIGGER spool_installer_binding_immutable BEFORE UPDATE ON spool_installer_grant_bindings
 BEGIN SELECT RAISE(ABORT,'installer_binding_immutable'); END;

-- A rolled-back exporter or importer discovers authority tables dynamically.
-- Refuse its job before it can stage or read their rows.
CREATE TRIGGER spool_installer_archive_authority_guard BEFORE INSERT ON rer_portability_jobs
 WHEN NEW.kind IN ('export','browser-export','import') AND EXISTS (
  SELECT 1 FROM json_each(NEW.metadata, CASE NEW.kind WHEN 'export' THEN '$.manifest.tables'
   WHEN 'browser-export' THEN '$.tables' ELSE '$.targets' END) candidate
  WHERE lower(json_extract(candidate.value,'$.name')) IN ('agent_door_installer_grants','spool_installer_grant_bindings','spool_installer_issue_target','spool_installer_request_receipts')
 ) BEGIN SELECT RAISE(ABORT,'archive_installer_authority_inventory'); END;
