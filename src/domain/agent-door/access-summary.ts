import { ToolRefusal } from '../../modules/agent-door/index.ts';

type Grant = { project: string; role: string };
export interface AccessPerson { id: string; name: string; email: string; role: string }

const labels: Record<string, string> = { admin: 'Admin', billing: 'Billing', maintainer: 'Maintainer', member: 'Member', 'read-only': 'Read only', owner: 'Owner' };
const label = (role: string) => labels[role] ?? role;

/** What a person who approves a change of access reads: who it is about, and what they gain and lose. */
export async function accessSummary(db: D1Database, person: AccessPerson, role: string, grants: Grant[]) {
 const current = (await db.prepare('SELECT project,role FROM spool_project_grants WHERE member=? ORDER BY project').bind(person.id).all<Grant>()).results;
 const ids = [...new Set([...grants, ...current].map(grant => grant.project))];
 // Two projects may carry one name. Only then does the id say which one is meant.
 const projects = new Map((await db.prepare(`SELECT p.id,CASE WHEN EXISTS(SELECT 1 FROM projects o WHERE o.name=p.name AND o.id<>p.id) THEN p.name||' ('||p.id||')' ELSE p.name END name
  FROM projects p WHERE p.id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all<{ id: string; name: string }>()).results.map(row => [row.id, row.name]));
 if (ids.some(id => !projects.has(id))) throw new ToolRefusal('not_found');
 const before = new Map(current.map(grant => [grant.project, grant.role])), after = new Map(grants.map(grant => [grant.project, grant.role]));
 const kept = grants.filter(grant => before.get(grant.project) === grant.role);
 const items = [
  ...person.role !== 'admin' && role === 'admin' ? ['Adds every project, now and later: an admin opens them all'] : [],
  ...person.role === 'admin' && role !== 'admin' ? ['Takes away every project not named here: only an admin opens them all'] : [],
  ...grants.filter(grant => !before.has(grant.project)).map(grant => `Adds ${projects.get(grant.project)} as ${label(grant.role)}`),
  ...grants.filter(grant => before.has(grant.project) && before.get(grant.project) !== grant.role)
   .map(grant => `Changes ${projects.get(grant.project)} from ${label(before.get(grant.project)!)} to ${label(grant.role)}`),
  ...current.filter(grant => !after.has(grant.project)).map(grant => `Takes away ${projects.get(grant.project)} (${label(grant.role)})`),
  ...kept.length ? [`Keeps ${kept.map(grant => `${projects.get(grant.project)} (${label(grant.role)})`).join(', ')}`] : [],
 ];
 return {
  target: { id: person.id, name: person.name || person.email, email: person.email },
  role: person.role === role ? `${label(role)}, as before` : `${label(role)}, until now ${label(person.role)}`,
  items: items.length ? items : ['No project is added or taken away'],
 };
}
