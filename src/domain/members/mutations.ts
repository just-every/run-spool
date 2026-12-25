import { AuthError } from '../../modules/operator-auth/index.mjs';
import { normalizeEmail } from '../../modules/operator-auth/policy.mjs';
import type { MailMessage } from '../../modules/operator-auth/index.mjs';
import { operatorMail, mailSuppressed } from '../../auth/mail.server.mjs';
import { localInvitation } from './local-invitations';
import { operatorAuth } from '../../auth/session.server';
import { ownerBatch } from '../owner-authority';
import { auditCommit } from '../audit/context';
import { fields, name, role, version, grants, check } from './input';
import { mailedInvitation, unsavedInvitation, withdrawUnsentInvitation } from './unsaved-invitation';
import { s, type TeamSession } from './model';
import type { NativeAuthority } from '../agent-door/native-authority';
import type { Bindings } from '../../auth/bindings';

export async function invite(request: Request, env: Bindings, session: NativeAuthority, organization: string, input: any) {
 fields(input,['email','name','role','grants']);
 // Source roles map to existing product authority, never native ownership.
 // Only the installation owner can approve an imported authority mapping.
 const imported=input.role==='owner'||input.role==='manager';
 if(imported&&session.operator.role!=='owner')throw new AuthError('Only the owner can map imported roles',403);
 const memberRole=role(input.role==='owner'?'admin':input.role==='manager'?'member':input.role);
 const email=normalizeEmail(input.email), displayName=name(input.name), access=await grants(env.DB,organization,input.grants);
 if(input.role==='manager'&&access.some(grant=>grant.role!=='maintainer'))throw new AuthError('Choose explicit maintainer projects for an imported manager',400);
 if (memberRole==='billing'&&access.length) throw new AuthError('Billing has no project grants',400);
 if (env.MAIL_PROVIDER === 'none' && !mailSuppressed(env)) throw new AuthError('mail_unavailable',503);
 const existing=await s(env.DB,'SELECT * FROM spool_members WHERE email=?',email).first<any>();
 const native=await s(env.DB,'SELECT id,status,role FROM oa_operators WHERE email=?',email).first<any>();
 if (existing?.state==='active') throw new AuthError(native?.status==='invited'
  ? 'Member already invited. Use Manage access → Remove member to remove the pending invitation, then invite this address again.'
  : 'Member already invited',409);
 if (native?.role==='owner') throw new AuthError('Owner already belongs to this organization',409);
 if (native?.status==='inactive') {
  // A fresh native invitation, rather than reactivation, proves the person
  // again. The cancellation witness never revives an old session or key.
  await ownerBatch(env.DB,session,[s(env.DB,'INSERT OR REPLACE INTO oa_invitation_cancellations(operator_id,operator_version) SELECT id,version FROM oa_operators WHERE id=? AND status=\'inactive\'',native.id)]);
 }
 const inviteId=crypto.randomUUID();
 const captured: { local: Awaited<ReturnType<typeof localInvitation>>; answer?: string } = { local: null };
 const earlier=!mailSuppressed(env)&&await mailedInvitation(env.DB,native);
 let sent: { delivery?: string; inviteUrl?: string } | null = null;
 if (native?.status!=='active'&&!earlier) {
  const sender=operatorMail(env);
  sent=await operatorAuth(env,true,sender && {async send(message: MailMessage) {
   const result=await sender.send(message);
   captured.answer=result.status;
   if(result.status==='development')captured.local=await localInvitation(env,session,inviteId,message);
   return result;
  }}).invite(request,{email,displayName,role:'member',returnTo:'/'});
 }
 const { local }=captured, id=existing?.id??crypto.randomUUID();
 const save=async()=>{
  const person=await s(env.DB,'SELECT id,status FROM oa_operators WHERE email=?',email).first<any>();
  if (!person) throw new AuthError('Invitation not confirmed',503);
  const time=Date.now();
  await ownerBatch(env.DB,session,[
   check(env.DB,"EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND status IN ('invited','active'))",person.id),
   s(env.DB,`INSERT INTO spool_members(id,organization,operator_id,email,name,role,state,version,created) VALUES(?,?,?,?,?,?,'active',1,?)
    ON CONFLICT(id) DO UPDATE SET operator_id=excluded.operator_id,name=excluded.name,role=excluded.role,state='active',version=spool_members.version+1`,id,organization,person.id,email,displayName,memberRole,time),
   s(env.DB,'DELETE FROM spool_project_grants WHERE member=?',id),
   ...access.map(g=>s(env.DB,'INSERT INTO spool_project_grants VALUES(?,?,?,?)',id,g.project,g.role,time)),
   s(env.DB,'INSERT INTO spool_member_invites VALUES(?,?,?,?)',inviteId,id,time,person.status==='active'?'accepted':'invited'),
   ...(local ? [s(env.DB,'INSERT INTO spool_local_invite_links VALUES(?,?,?,?)',inviteId,local.tokenId,session.operator.id,local.envelope)] : []),auditCommit(env.DB),
  ]);
  return person.status==='active'?'accepted':'invited';
 };
 const status=await save().catch(async error=>{
  if(earlier||captured.answer==='accepted'||captured.answer==='uncertain')throw unsavedInvitation();
  if(sent)await withdrawUnsentInvitation(env.DB,email).catch(()=>{});
  throw error;
 });
 if(sent?.delivery==='failed')return {id,status,delivery:'failed',inviteUrl:sent.inviteUrl};
 // The sign-in module answers alike for a confirmed mail and for one whose answer was lost.
 return {id,status,...(earlier?{delivery:'earlier'}:captured.answer==='uncertain'?{delivery:'uncertain'}:{})};
}

export async function updateMember(env: Bindings, session: NativeAuthority, organization: string, id: string, input: any, remove: boolean) {
 fields(input,remove?['version']:['version','role','grants']);
 const expected=version(input.version), member=await s(env.DB,'SELECT m.*,o.role native_role FROM spool_members m LEFT JOIN oa_operators o ON o.id=m.operator_id WHERE m.id=? AND m.organization=?',id,organization).first<any>();
 if (!member) throw new AuthError('Member not found',404);
 if (member.native_role==='owner'||member.operator_id===session.operator.id) throw new AuthError('Use owner transfer or another administrator',409);
 if (member.state!=='active'||member.version!==expected) throw new AuthError('Membership changed',409);
 const memberRole=remove?member.role:role(input.role), access=remove?[]:await grants(env.DB,organization,input.grants);
 if (memberRole==='billing'&&access.length) throw new AuthError('Billing has no project grants',400);
 const time=Date.now();
 await ownerBatch(env.DB,session,[
  check(env.DB,"EXISTS(SELECT 1 FROM spool_members m WHERE m.id=? AND m.version=? AND m.state='active' AND NOT EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=m.operator_id AND o.role='owner'))",id,expected),
  s(env.DB,"UPDATE spool_members SET role=?,state=?,version=version+1 WHERE id=?",memberRole,remove?'removed':'active',id),
  s(env.DB,'DELETE FROM spool_project_grants WHERE member=?',id),
  ...access.map(g=>s(env.DB,'INSERT INTO spool_project_grants VALUES(?,?,?,?)',id,g.project,g.role,time)),
  // A narrowed grant is permanent retirement of the old key, so restoring a
  // grant later cannot resurrect a credential from before the change.
  s(env.DB,`UPDATE credentials SET revoked=COALESCE(revoked,?) WHERE minted_by=? AND (?=1 OR ? NOT IN ('admin','member') OR (?<>'admin' AND project NOT IN (SELECT project FROM spool_project_grants WHERE member=? AND role IN ('member','maintainer'))))`,time,member.operator_id,Number(remove),memberRole,memberRole,id),
  s(env.DB,'DELETE FROM spool_pending_roster_scopes WHERE member=?',id),
  ...(remove?[
   s(env.DB,'DELETE FROM spool_pending_roster_members WHERE member=?',id),
   s(env.DB,"UPDATE oa_operators SET status='inactive' WHERE id=? AND role<>'owner'",member.operator_id),
   s(env.DB,'UPDATE oa_sessions SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id=?',time,member.operator_id),
   s(env.DB,'UPDATE oa_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id=? OR issuer_id=?',time,member.operator_id,member.operator_id),
   s(env.DB,'UPDATE oa_credentials SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id=?',time,member.operator_id),
   s(env.DB,"UPDATE spool_service_accounts SET state='removed',version=version+1 WHERE sponsor=? AND state='active'",member.operator_id),
   s(env.DB,"UPDATE spool_member_invites SET state='cancelled' WHERE member=? AND state='invited'",id),
  ]:[]),auditCommit(env.DB),
 ]);
 return {ok:true,version:expected+1};
}
