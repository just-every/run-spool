// Installation-local transfer continuity. Signed .56 purges every import job
// together with this checkpoint. Neither the checkpoint nor import jobs travel
// in archives. Only Base's verified mailbox can authorize a delivery.
const checkpointId = "'spool:mail-restore-checkpoint'";
const checkpointKind = "'spool-mail-restore-checkpoint'";
const checkpoint = `id=${checkpointId} AND kind=${checkpointKind}`;
const lastPublication = `SELECT id FROM rer_portability_jobs
  WHERE kind='import' AND phase='complete' ORDER BY rowid DESC LIMIT 1`;
const lastRestoreFact = `SELECT sequence FROM spool_audit_events
  WHERE project_label IS NULL AND action='archive.restore' AND subject_kind='installation'
    AND outcome='succeeded' AND source IN ('transaction','service')
  ORDER BY sequence DESC LIMIT 1`;

// Base evaluates this inside the transaction that consumes the owner's proof
// and creates the native session or first provider grant. Neither retention
// nor put-back can erase the audit sequence recorded in that mailbox.
export const mailRestoreGenerationSql = `SELECT COALESCE((${lastRestoreFact}),0) AS generation`;
const confirmedOwner = `SELECT 1 FROM oa_owner_mailboxes m JOIN oa_mail_proof_owner o
  ON o.id=m.operator_id AND o.version=m.operator_version
  WHERE m.email=json_array('confirmed-mailbox/2',o.email,state.generation)`;

// A retained checkpoint and unchanged last publication prove that even an
// apparently successful .56 audit transition was an unpublished abort. A
// missing checkpoint or newer publication uses the durable conservative fact.
// Publication always upserts an epoch for the serving source. Its absence
// rules out a committed restore even after .56 has purged transfer history.
const retainedGenerationSql = `SELECT COALESCE((
  SELECT json_extract(metadata,'$.generation') FROM rer_portability_jobs WHERE ${checkpoint}
    AND json_extract(metadata,'$.publication') IS (${lastPublication})
), CASE WHEN EXISTS (
  SELECT 1 FROM rer_portability_epochs e JOIN rer_portability_state s
    ON s.id=1 AND s.source_identity=e.source
) THEN (${lastRestoreFact}) END, 0) AS generation`;

// Reservation prefers the exact audit generation written by fresh proof, even
// when the checkpoint still describes an earlier, distinguishable .56 abort.
export const proofGenerationSql = `SELECT CASE WHEN EXISTS (${confirmedOwner})
  THEN state.generation ELSE (${retainedGenerationSql}) END AS generation
  FROM (${mailRestoreGenerationSql}) state`;

// Establish continuity only for a mailbox already verified by Base. This also
// records the new terminal import after genuine post-restore reconfirmation.
export async function checkpointOwnerMailbox(db) {
  const ready = await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type IN ('table','view') AND name IN ('oa_owner_mailboxes','oa_mail_proof_owner','rer_portability_jobs','spool_audit_events')").first();
  if (ready.n !== 4) return;
  await db.prepare(`INSERT INTO rer_portability_jobs(id,kind,actor,phase,completed,metadata)
    SELECT ${checkpointId},${checkpointKind},'installation','checkpoint',0,
      json_object('generation',state.generation,'publication',(${lastPublication}))
    FROM (${mailRestoreGenerationSql}) state WHERE EXISTS (
      ${confirmedOwner})
    ON CONFLICT(id) DO UPDATE SET metadata=excluded.metadata
    WHERE rer_portability_jobs.kind=excluded.kind AND rer_portability_jobs.metadata<>excluded.metadata`).run();
}

// Resolve the retained job history before the .57 purge drops it. Only the
// generation survives. The .56 purge deletes the checkpoint along with jobs.
export async function purgeTransferJobs(db) {
  const audit = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='spool_audit_events'").first();
  if (!audit) return [db.prepare('DELETE FROM rer_portability_jobs')];
  return [
    db.prepare(`UPDATE rer_portability_jobs SET metadata=json_object('generation',(${retainedGenerationSql}),'publication',NULL) WHERE ${checkpoint}`),
    db.prepare(`DELETE FROM rer_portability_jobs WHERE NOT (${checkpoint})`),
  ];
}
