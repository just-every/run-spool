import { s } from './model.ts';

export const liveMember = `EXISTS(SELECT 1 FROM ik_provenance v JOIN ik_jobs j ON j.id=v.job_id
 WHERE v.destination='spool-owner' AND v.target_kind='import-proposal' AND v.target_id=p.id AND v.reversed=0 AND j.state='completed')`;

/** Only a normal sign-in request can materialize a directory admission. A
 * removed member, restored archive or occupied identity cannot
 * reactivate or acquire a different account. Native mail/SSO proof follows. */
export async function prepareRosterSignIn(db:D1Database, email:string) {
 const eligible=`FROM spool_members m JOIN spool_pending_roster_members pending ON pending.member=m.id
  LEFT JOIN spool_import_proposals p ON p.id=m.id AND p.kind='member'
  WHERE (json_extract(p.payload,'$.directory.state') IS NOT 'active' OR ${liveMember}) AND m.email=? AND m.state='active' AND m.operator_id IS NULL
    AND NOT EXISTS(SELECT 1 FROM oa_operators o WHERE o.email=m.email)`;
 const member=await s(db,`SELECT m.id ${eligible}`,email).first<{id:string}>();
 if(!member)return;
 // Re-evaluate eligibility in the same transaction that admits the identity.
 // Only the winning insert can bind a member. Never revive a removed operator.
 const operator='sentry-member-'+crypto.randomUUID();
 await db.batch([
  s(db,`INSERT INTO oa_operators(id,email,display_name,role,status,created_at)
   SELECT ?,m.email,m.name,'member','active',? ${eligible} AND m.id=?`,operator,Date.now(),email,member.id),
  s(db,`UPDATE spool_members SET operator_id=? WHERE id=? AND state='active' AND operator_id IS NULL
    AND EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND email=spool_members.email)`,operator,member.id,operator),
 ]);
 return operator;
}

/** Called only by native auth after it has confirmed the person's proof.
 * Bump the membership version once so a later sign-in cannot replay the
 * captured scopes over a native edit or removal. */
export async function completeRosterSignIn(db:D1Database, operator:string) {
 if(!operator.startsWith('sentry-member-'))return;
 const pending=`FROM spool_members m JOIN spool_pending_roster_members a ON a.member=m.id
   WHERE m.operator_id=? AND m.state='active'`;
 await db.batch([
  s(db,`INSERT INTO spool_project_grants(member,project,role,created)
   SELECT m.id,g.project,g.role,? FROM spool_members m JOIN spool_pending_roster_scopes g ON g.member=m.id
   JOIN spool_project_teams t ON t.project=g.project AND t.organization=m.organization
   WHERE m.operator_id=? AND m.state='active' AND m.version=1 AND m.role='member'`,Date.now(),operator),
  s(db,`UPDATE spool_members SET version=version+1 WHERE id IN (SELECT m.id ${pending})`,operator),
  s(db,`DELETE FROM spool_pending_roster_members WHERE member IN (SELECT m.id ${pending})`,operator),
 ]);
}
