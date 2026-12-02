-- The owner's native admission outlives the source capture. Its reviewed scopes
-- authorize no request until native sign-in confirms the mailbox.
CREATE TABLE spool_pending_roster_members (
 member TEXT PRIMARY KEY NOT NULL REFERENCES spool_members(id) ON DELETE CASCADE
);
CREATE TABLE spool_pending_roster_scopes (
 member TEXT NOT NULL REFERENCES spool_pending_roster_members(member) ON DELETE CASCADE,
 project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 role TEXT NOT NULL CHECK(role IN ('member','maintainer')),
 PRIMARY KEY(member,project)
);
CREATE INDEX spool_pending_roster_project ON spool_pending_roster_scopes(project);

-- Retain only earlier, separately admitted native members with live custody.
-- Restored rosters are inert. An edited native grant takes precedence.
INSERT INTO spool_pending_roster_members(member)
 SELECT m.id FROM spool_members m JOIN spool_import_proposals p ON p.id=m.id
 WHERE m.state='active' AND p.kind='member' AND p.state='pending' AND p.version>1
 AND json_extract(p.payload,'$.email')=m.email AND json_extract(p.payload,'$.directoryEligible')=1
 AND (m.operator_id IS NULL OR (m.operator_id LIKE 'sentry-member-%' AND
 NOT EXISTS(SELECT 1 FROM oa_sessions s WHERE s.operator_id=m.operator_id AND s.kind IN ('oidc','native'))))
 AND EXISTS(SELECT 1 FROM ik_provenance v JOIN ik_jobs j ON j.id=v.job_id
 WHERE v.destination='spool-owner' AND v.target_kind='import-proposal' AND v.target_id=p.id AND v.reversed=0 AND j.state='completed');

INSERT INTO spool_pending_roster_scopes(member,project,role)
 SELECT m.id,t.project,json_extract(g.value,'$.role') FROM spool_pending_roster_members a
 JOIN spool_members m ON a.member=m.id JOIN spool_import_proposals p ON p.id=m.id
 JOIN json_each(p.payload,'$.grants') g JOIN spool_project_teams t
 ON t.project=json_extract(g.value,'$.project') AND t.organization=m.organization
 WHERE m.version=1 AND m.role='member';
