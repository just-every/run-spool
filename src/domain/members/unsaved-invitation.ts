import { AuthError } from '../../modules/operator-auth/index.mjs';
import { s } from './model';

/** The mail of an earlier try may have arrived although its member record was not saved. Its link counts only while
 * opening it would still sign the person in: unused, unexpired, and from somebody who may still invite. */
export async function mailedInvitation(db: D1Database, native: { id: string; status: string } | null): Promise<boolean> {
 return native?.status === 'invited' && !!await s(db, `SELECT 1 FROM oa_tokens t JOIN oa_operators o ON o.id=t.operator_id JOIN oa_operators i ON i.id=t.issuer_id
  WHERE t.operator_id=? AND t.kind='invite' AND t.revoked_at IS NULL AND t.consumed_at IS NULL AND t.expires_at>?
   AND t.operator_version=o.version AND i.status='active' AND i.version=t.issuer_version
   AND (i.role='owner' OR EXISTS(SELECT 1 FROM spool_members m WHERE m.operator_id=i.id AND m.role='admin' AND m.state='active'))`,
 native.id, Date.now()).first();
}

/** No mail left and nobody was shown the link, so the next try must start with a new one. */
export const withdrawUnsentInvitation = (db: D1Database, email: string) => s(db, `UPDATE oa_tokens SET revoked_at=? WHERE kind='invite' AND consumed_at IS NULL AND revoked_at IS NULL
 AND operator_id=(SELECT id FROM oa_operators WHERE email=? AND status='invited')
 AND NOT EXISTS(SELECT 1 FROM spool_members m WHERE m.operator_id=oa_tokens.operator_id AND m.state='active')`, Date.now(), email).run();

export const unsavedInvitation = () => Object.assign(
 new AuthError('The invitation may have been sent, but it was not saved here. Invite the same address again, with the role and projects you want, to save it. No second email is sent while the first link works.', 503),
 { uncertain: true },
);
