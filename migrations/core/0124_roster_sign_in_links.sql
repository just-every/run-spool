-- Store only the native link digest until the admitted member proves their email.
CREATE TABLE spool_roster_sign_in_links (
 digest TEXT PRIMARY KEY NOT NULL,
 member TEXT NOT NULL REFERENCES spool_pending_roster_members(member) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,
 return_to TEXT NOT NULL
);
CREATE INDEX spool_roster_sign_in_member ON spool_roster_sign_in_links(member);
CREATE INDEX spool_roster_sign_in_expiry ON spool_roster_sign_in_links(expires_at);
