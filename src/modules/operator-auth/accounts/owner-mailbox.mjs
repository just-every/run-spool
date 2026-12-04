// Keep the .57 confirmation in the installation's existing, nonportable mailbox
// row. Older writers stored a bare address, including on versions whose restore
// preserved that row. Only a verified sign-in can write the versioned value.
// Signed .56 and .57 append the installation's restore fact at commit, after
// importing archive history. Its sequence survives transfer cleanup (0077).
export const confirmedMailboxValue = `json_array('confirmed-mailbox/2', o.email,
  COALESCE((SELECT sequence FROM spool_audit_events
    WHERE project_label IS NULL AND action='archive.restore' AND subject_kind='installation'
    AND outcome='succeeded' AND source IN ('transaction','service')
    ORDER BY sequence DESC LIMIT 1), 0))`;

// Used inside the transaction that issues the session from a verified address.
// The bootstrap record, active role, operator revision and mailbox must all
// agree at the write, even if the account changed during provider verification.
export async function recordOwnerMailbox(store, sessionId, email) {
  if (!email || !await store.first("SELECT 1 FROM sqlite_master WHERE type='table' AND name='oa_owner_mailboxes'")) return [];
  return [[`INSERT INTO oa_owner_mailboxes(operator_id,operator_version,email)
    SELECT o.id,o.version,${confirmedMailboxValue} FROM oa_sessions s
    JOIN oa_mail_proof_owner o ON o.id=s.operator_id AND o.version=s.operator_version
    WHERE s.id=? AND o.email=?
    ON CONFLICT(operator_id) DO UPDATE SET operator_version=excluded.operator_version,email=excluded.email`, [sessionId, email]]];
}
