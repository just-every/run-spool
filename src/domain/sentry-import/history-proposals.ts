import { rosterEdit } from './roster-targets';

export const proposalKinds:Readonly<Record<string,string>>={
 members:'member',teams:'team',ownership:'ownership',rules:'alert',workflows:'alert',detectors:'alert',
};

const proposalColumns=['id','project','kind','payload','state','version','created'];
const memberDependants=[
 ['spool_roster_sign_in_links','member'],['spool_team_digest_settings','member'],['spool_team_snoozes','creator'],
 ['spool_team_mail','member'],['spool_follow_up_alternates','member'],
];

// This SELECT runs both before and after each native batch. For created
// proposals, membership and pending scopes must exist exactly when the job's
// write exists. A native activation or a sign-in link has separate custody.
export const proposalConflicts=`
 SELECT 1 FROM current x LEFT JOIN spool_import_proposals p ON p.id=x.id
 WHERE x.kind='import-proposal' AND CASE
  WHEN (p.id IS NOT NULL)<>x.applied THEN 1
  WHEN x.applied AND (${proposalColumns.map(c=>'p.'+c).join(',')}) IS NOT
    (${proposalColumns.map(c=>`json_extract(x.native,'$.${c}')`).join(',')}) THEN 1
  WHEN x.applied AND (SELECT m.source FROM sentry_import_targets m WHERE m.kind=x.kind AND m.id=x.id) IS NOT x.source THEN 1
  WHEN x.applied AND ${rosterEdit('import-proposal','p','NULL')} THEN 1
  WHEN json_extract(x.native,'$.kind')<>'member' THEN 0
  WHEN EXISTS(SELECT 1 FROM spool_members m WHERE m.id=x.id) <>
    (x.applied AND json_extract(json_extract(x.native,'$.payload'),'$.directory.state') IS 'active') THEN 1
  WHEN json_extract(json_extract(x.native,'$.payload'),'$.directory.state') IS 'active' AND
    EXISTS(SELECT 1 FROM oa_operators o WHERE o.email=json_extract(json_extract(x.native,'$.payload'),'$.email')) THEN 1
  WHEN EXISTS(SELECT 1 FROM alert_target_destinations d WHERE d.target_type='member' AND d.target=x.id) THEN 1
  ${memberDependants.map(([table,column])=>`WHEN EXISTS(SELECT 1 FROM ${table} c WHERE c.${column}=x.id) THEN 1`).join('\n  ')}
  ELSE 0 END`;
