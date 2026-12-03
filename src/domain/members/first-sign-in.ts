import type { DeferredEmailSignIn } from '../../modules/operator-auth/index.mjs';
import { s } from './model.ts';

export const liveMember = `EXISTS(SELECT 1 FROM ik_provenance v JOIN ik_jobs j ON j.id=v.job_id
 WHERE v.destination='spool-owner' AND v.target_kind='import-proposal' AND v.target_id=p.id AND v.reversed=0 AND j.state='completed')`;

// A separately reviewed admission or a membership kept after project erasure
// can outlive the capture. Automatic admissions with live source rows need
// completed custody, including while an undo is in progress.
const eligible = `m.state='active' AND m.operator_id IS NULL
 AND (json_extract(p.payload,'$.directory.state') IS NOT 'active' OR ${liveMember})
 AND NOT EXISTS(SELECT 1 FROM oa_operators o WHERE o.email=m.email)
 AND NOT EXISTS(SELECT 1 FROM oa_domain_rules d WHERE d.domain=substr(m.email,instr(m.email,'@')+1))`;
const roster = `FROM spool_members m JOIN spool_pending_roster_members a ON a.member=m.id
 LEFT JOIN spool_import_proposals p ON p.id=m.id AND p.kind='member'`;
const proof = `${roster} JOIN spool_roster_sign_in_links l ON l.member=m.id
 WHERE l.digest=? AND l.expires_at>? AND ${eligible}`;

type Consume = DeferredEmailSignIn['consume'];

// The email token's digest is the only pre-confirmation credential. The
// transaction checks live custody again and creates the account, its current
// scopes and its first native session together. Removing the pending member
// burns all earlier links for that admission, including on undo or removal.
async function completeRosterSignIn(db:D1Database, digest:Parameters<Consume>[0], email:Parameters<Consume>[1], now:Parameters<Consume>[2], session:Parameters<Consume>[3]) {
 const operator='sentry-member-'+crypto.randomUUID();
 const result = await db.batch<{returnTo:string}>([
  s(db,`INSERT INTO oa_operators(id,email,display_name,role,status,created_at)
    SELECT ?,m.email,m.name,'member','active',? ${proof} AND m.email=?`,operator,now,digest,now,email),
  s(db,`UPDATE spool_members SET operator_id=? WHERE id=(SELECT member FROM spool_roster_sign_in_links WHERE digest=?)
    AND EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND email=spool_members.email)`,operator,digest,operator),
  s(db,`INSERT INTO spool_project_grants(member,project,role,created)
    SELECT m.id,g.project,g.role,? FROM spool_members m JOIN spool_pending_roster_scopes g ON g.member=m.id
    JOIN spool_project_teams t ON t.project=g.project AND t.organization=m.organization
    WHERE m.operator_id=? AND m.version=1 AND m.role='member'`,now,operator),
  s(db,'UPDATE spool_members SET version=version+1 WHERE operator_id=?',operator),
  s(db,`INSERT INTO oa_sessions(id,token_hash,operator_id,operator_version,kind,created_at,expires_at)
    SELECT ?,?,o.id,o.version,'native',?,? FROM oa_operators o WHERE o.id=?`,session.id,session.hash,now,session.expiresAt,operator),
  s(db,`SELECT return_to AS returnTo FROM spool_roster_sign_in_links
    WHERE digest=? AND EXISTS(SELECT 1 FROM oa_operators WHERE id=?)`,digest,operator),
  s(db,`DELETE FROM spool_pending_roster_members WHERE member IN (SELECT id FROM spool_members WHERE operator_id=?)`,operator),
 ]);
 return result.at(-2)?.results[0] ?? null;
}

export function rosterEmailSignIn(db:D1Database): DeferredEmailSignIn {
 return {
  async issue({email,hash,expiresAt,returnTo,now}) {
   const link=await s(db,`INSERT INTO spool_roster_sign_in_links(digest,member,expires_at,return_to)
     SELECT ?,m.id,?,? ${roster} WHERE m.email=? AND ${eligible} AND ?>? RETURNING digest`,
    hash,expiresAt,returnTo,email,expiresAt,now).first();
   return !!link;
  },
  async revoke(digest) {
   await s(db,'DELETE FROM spool_roster_sign_in_links WHERE digest=?',digest).run();
  },
  preview:(digest,now)=>s(db,`SELECT m.email,l.expires_at AS expiresAt ${proof}`,digest,now).first<{email:string;expiresAt:number}>(),
  consume:(digest,email,now,session)=>completeRosterSignIn(db,digest,email,now,session),
 };
}
