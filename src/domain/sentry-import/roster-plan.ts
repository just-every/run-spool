import type { D1Database } from '../../modules/import-kit/src/d1/types';
import type { ParsedRecord, SourceBundle } from '../../modules/import-kit/src/types.ts';
import { normalizeEmail } from '../../modules/operator-auth/policy.mjs';
import { importedTeamName } from './roster-team';

export interface RosterDestination {
 workspace: string;
 owner: string;
 occupied: Map<string, string | null>;
}
export interface ImportedProjectTeam { workspace: string; team: string }
export type RosterAdmission = { state: 'active'; workspace: string } | { state: 'existing' | 'held'; reason: string };

export async function rosterDestination(db: D1Database, owner: string, records?: ParsedRecord[]): Promise<RosterDestination | undefined> {
 const workspace = (await db.prepare('SELECT id FROM spool_organizations LIMIT 1').first<{id:string}>())?.id;
 if (!workspace) return undefined;
 const emails=records?.filter(r=>r.kind==='members').map(r=>normalizeEmail((r.payload as any).data.email));
 if (emails?.length===0) return {workspace,owner,occupied:new Map()};
 const selected=emails!==undefined?' WHERE email IN (SELECT value FROM json_each(?))':'';
 const query=db.prepare(`SELECT * FROM (SELECT m.email,CASE WHEN json_extract(p.payload,'$.directory.state')='active' THEN m.id END AS id
  FROM spool_members m LEFT JOIN spool_import_proposals p ON p.id=m.id AND p.kind='member'
  UNION ALL SELECT email,NULL FROM oa_operators WHERE NOT EXISTS(SELECT 1 FROM spool_members WHERE spool_members.email=oa_operators.email))${selected}`);
 const {results}=await (emails===undefined?query:query.bind(JSON.stringify(emails))).all<{email:string;id:string|null}>();
 return { workspace, owner, occupied: new Map(results.map(row => [row.email, row.id])) };
}

export function sourceRoster(bundle: SourceBundle, destination?: RosterDestination) {
 const teams = bundle.records.filter(row => row.kind === 'teams').map(row => (row.payload as any).data);
 const links = bundle.records.filter(row => row.kind === 'team-members').map(row => row.payload as any);
 const sourceAddresses = new Map<string, Set<string>>();
 if (destination) for (const row of bundle.records.filter(row => row.kind === 'members')) {
  const data = (row.payload as any).data;
  let email;
  try { email = normalizeEmail(data.email); } catch { continue; }
  const ids = sourceAddresses.get(email) ?? new Set<string>();
  ids.add(data.id);
  sourceAddresses.set(email, ids);
 }
 const covers = (team: any, project: any) =>
  (Array.isArray(project.teams) && project.teams.some((link: any) => link?.id === team.id || link?.slug === team.slug)) ||
  (Array.isArray(team.projects) && team.projects.some((link: any) => link?.slug === project.slug));
 return {
  teams, links, covers,
  projectTeam(project: any): ImportedProjectTeam | undefined {
   if (!destination) return undefined;
   const names = teams.filter(team => covers(team, project)).map(team => importedTeamName(team.name));
   return { workspace: destination.workspace, team: names.length === 1 && names[0] ? names[0] : 'Imported project' };
  },
  admission(id: string, member: {email:string;name:string;sourceState:string;directoryEligible:boolean}, scopeCount: number): RosterAdmission | undefined {
   if (!destination) return undefined;
   if (member.sourceState !== 'active') return { state: 'held', reason: member.sourceState };
   if (member.email === destination.owner) return { state: 'existing', reason: 'installation_owner' };
   if (!member.directoryEligible) return { state: 'held', reason: 'source_identity_restricted' };
   if ((sourceAddresses.get(member.email)?.size ?? 0) > 1) return { state: 'held', reason: 'duplicate_source_address' };
   if (destination.occupied.has(member.email) && destination.occupied.get(member.email) !== id) {
    return { state: 'held', reason: 'existing_native_identity' };
   }
   if (member.name.length > 120 || /[\x00-\x1f\x7f]/.test(member.name) || scopeCount > 100) {
    return { state: 'held', reason: 'unsupported_native_scope' };
   }
   return { state: 'active', workspace: destination.workspace };
  },
 };
}
