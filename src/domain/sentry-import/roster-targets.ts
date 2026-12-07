import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';
import type { TargetRow } from '../../modules/import-kit/src/types.ts';

const sql = (sql: string, ...params: unknown[]): D1Sql => ({ sql, params });
const proposalActive = (payload: string) => `json_extract(${payload},'$.directory.state')='active'`;
const teamSource = (source: string, key: string) => `json_extract(${source},'$.directoryTeam.${key}')`;
const currentAutoMember = "SELECT 1 FROM spool_import_proposals WHERE id=? AND kind='member' AND json_extract(payload,'$.directory.state')='active'";
export function rosterEdit(kind: string, native: string, source: string): string {
 if (kind === 'project') return `(${source} IS NOT NULL AND (
   (${teamSource(source,'workspace')} IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM spool_project_teams t WHERE t.project=${native}.id
     AND t.organization=${teamSource(source,'workspace')} AND t.team=${teamSource(source,'team')}))
   OR EXISTS(SELECT 1 FROM spool_project_grants g WHERE g.project=${native}.id
     UNION ALL SELECT 1 FROM spool_service_scopes s WHERE s.project=${native}.id)))`;
 if (kind !== 'import-proposal') return '0';
 const payload = `${native}.payload`;
 return `(${native}.kind='member' AND ${proposalActive(payload)} AND NOT EXISTS(
   SELECT 1 FROM spool_members m JOIN spool_pending_roster_members p ON p.member=m.id
    WHERE m.id=${native}.id AND CASE
      WHEN m.operator_id IS NOT NULL THEN 0
      WHEN json_array(m.organization,m.state,m.version,m.email,m.name,m.role,m.created)
          <>json_array(json_extract(${payload},'$.directory.workspace'),'active',1,
             json_extract(${payload},'$.email'),json_extract(${payload},'$.name'),json_extract(${payload},'$.role'),${native}.created) THEN 0
      WHEN EXISTS(SELECT 1 FROM spool_member_invites i WHERE i.member=m.id) THEN 0
      WHEN EXISTS(SELECT 1 FROM spool_project_grants g WHERE g.member=m.id) THEN 0
      WHEN (SELECT count(*) FROM spool_pending_roster_scopes s WHERE s.member=m.id)
        IS NOT json_array_length(${payload},'$.grants') THEN 0
      WHEN EXISTS(SELECT 1 FROM json_each(${payload},'$.grants') g
        LEFT JOIN spool_pending_roster_scopes s ON s.member=m.id AND s.project=json_extract(g.value,'$.project')
           AND s.role=json_extract(g.value,'$.role') WHERE s.member IS NULL) THEN 0
      ELSE 1 END))`;
}

export function beforeRosterWrite(row: TargetRow): D1Sql[] {
 const native = (row.value as any).native;
 if (row.targetKind !== 'import-proposal' || native.kind !== 'member') return [];
 const directory = JSON.parse(native.payload).directory;
 if (!directory) return [];
 return removeRosterMember(row.targetId);
}

export function afterRosterWrite(row: TargetRow): D1Sql[] {
 const { native, source } = row.value as any;
 if (row.targetKind === 'project' && source?.directoryTeam) {
  const {workspace,team} = source.directoryTeam;
  return [sql(`INSERT INTO spool_project_teams(project,organization,team) VALUES(?,?,?)
    ON CONFLICT(project) DO UPDATE SET team=excluded.team WHERE organization=excluded.organization`,row.targetId,workspace,team)];
 }
 if (row.targetKind !== 'import-proposal' || native.kind !== 'member') return [];
 const member = JSON.parse(native.payload);
 if (member.directory?.state !== 'active') return [];
 return [
  sql(`INSERT INTO spool_members(id,organization,operator_id,email,name,role,state,version,created)
    SELECT ?,?,NULL,?,?,?,'active',1,? WHERE NOT EXISTS(SELECT 1 FROM oa_operators WHERE email=?)`,
    row.targetId,member.directory.workspace,member.email,member.name,member.role,native.created,member.email),
  sql('INSERT INTO spool_pending_roster_members(member) VALUES(?)',row.targetId),
  sql(`INSERT INTO spool_pending_roster_scopes(member,project,role)
    SELECT ?,t.project,json_extract(g.value,'$.role') FROM json_each(?) g JOIN spool_project_teams t
    ON t.project=json_extract(g.value,'$.project') AND t.organization=?`,
    row.targetId,JSON.stringify(member.grants),member.directory.workspace),
 ];
}

export function removeRosterMember(id: string): D1Sql[] {
 return [sql(`DELETE FROM spool_members WHERE id=? AND operator_id IS NULL AND version=1 AND EXISTS(${currentAutoMember})`,id,id)];
}
