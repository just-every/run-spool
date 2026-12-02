// An owner may admit a reviewed source member to the directory without issuing
// an invitation. Their first ordinary sign-in still requires native proof.
import { normalizeEmail } from '../../modules/operator-auth/policy.mjs';
import { ownerBatch, type OwnerSession } from '../owner-authority';
import { auditCommit } from '../audit/context';
import { canAdmitDirectoryMember } from './import-model';
import { bindImportedTeams } from './import-teams';
import { check, name, role } from './input';
import { s } from './model';

import { liveMember } from './first-sign-in';

export async function admitRosterMember(db:D1Database, session:OwnerSession, id:string, version:number, revision:unknown) {
 const source=await s(db,`SELECT p.*,t.revision sourceRevision,m.id admitted,m.state memberState FROM spool_import_proposals p
   JOIN sentry_import_targets t ON t.kind='import-proposal' AND t.id=p.id LEFT JOIN spool_members m ON m.id=p.id WHERE p.kind='member' AND p.id=? AND ${liveMember}`,id).first<any>();
 if(!source)return {status:'held',reason:'live_source_required'};
 if(source.admitted)return source.memberState==='active'
  ? {status:'unchanged',reason:'existing_membership',state:'active'}
  : {status:'held',reason:'native_membership_'+source.memberState};
 const member=JSON.parse(source.payload);
 if(source.state!=='pending'||source.version!==version||source.sourceRevision!==revision)return {status:'held',reason:'review_changed'};
 if(member.sourceState!=='active')return {status:'held',reason:'source_'+member.sourceState};
 if(member.email===session.operator.email)return {status:'unchanged',reason:'installation_owner'};
 if(!canAdmitDirectoryMember(member))return {status:'held',reason:'identity_policy_requires_review'};
 if(await s(db,`SELECT 1 FROM sentry_import_targets m JOIN sentry_import_targets other ON other.kind='import-proposal'
   AND json_extract(other.source,'$.organization')=json_extract(m.source,'$.organization')
   JOIN spool_import_proposals p ON p.id=other.id AND p.kind='member'
   WHERE m.kind='import-proposal' AND m.id=? AND p.id<>m.id AND json_extract(p.payload,'$.email')=?`,id,member.email).first())
  return {status:'held',reason:'ambiguous_source_address'};
 const org=await s(db,'SELECT id FROM spool_organizations LIMIT 1').first<{id:string}>();
 if(!org)return {status:'held',reason:'organization_required'};
 if(member.name.length>120||/[\x00-\x1f\x7f]/.test(member.name))return {status:'held',reason:'unsupported_native_name'};
 const email=normalizeEmail(member.email),display=name(member.name),memberRole=role(member.role);
 if(await s(db,'SELECT 1 FROM spool_members WHERE email=? UNION ALL SELECT 1 FROM oa_operators WHERE email=? LIMIT 1',email,email).first())
  return {status:'held',reason:'existing_native_identity'};
 // Check all named projects against this organization before reserving the
 // membership. No project grants or sign-in accounts are written by the move.
 const scopes=member.grants as {project:string;role:string}[];
 if(!Array.isArray(scopes)||scopes.length>100||scopes.some(g=>!['member','maintainer'].includes(g.role)))return {status:'held',reason:'unsupported_project_scope'};
 const teams=await bindImportedTeams(db,id,scopes,org.id);
 const projectIds=JSON.stringify(scopes.map(g=>g.project));
 await ownerBatch(db,session,[
  check(db,`EXISTS(SELECT 1 FROM spool_import_proposals p WHERE p.id=? AND p.state='pending' AND p.version=? AND p.payload=? AND ${liveMember}
   AND EXISTS(SELECT 1 FROM sentry_import_targets t WHERE t.id=p.id AND t.kind='import-proposal' AND t.revision=?))
   AND NOT EXISTS(SELECT 1 FROM oa_operators WHERE email=?)`,id,version,source.payload,source.sourceRevision,email),
  ...teams,
  check(db,'(SELECT COUNT(*) FROM spool_project_teams WHERE organization=? AND project IN (SELECT value FROM json_each(?)))=?',org.id,projectIds,scopes.length),
  s(db,`INSERT INTO spool_members(id,organization,operator_id,email,name,role,state,version,created) VALUES(?,?,NULL,?,?,?,'active',1,?)`,id,org.id,email,display,memberRole,source.created),
  s(db,'INSERT INTO spool_pending_roster_members(member) VALUES(?)',id),
  s(db,`INSERT INTO spool_pending_roster_scopes(member,project,role)
   SELECT ?,json_extract(value,'$.project'),json_extract(value,'$.role') FROM json_each(?)`,id,JSON.stringify(scopes)),
  // Existing catch-up/undo guards must fence this owner decision.
  s(db,'UPDATE spool_import_proposals SET version=version+1 WHERE id=?',id),auditCommit(db),
 ]);
 return {status:'admitted'};
}
