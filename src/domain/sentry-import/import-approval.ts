import { ToolRefusal, type ToolDefinition } from '../../modules/agent-door/index.ts';
import { approvalCovers } from './import-yes';
import type { ApprovalMark, SavedApproval } from '../../modules/agent-door/approvals.ts';
import type { Principal, Runtime } from '../../modules/agent-door/types.ts';
import type { D1Database as ImportDatabase, D1Sql } from '../../modules/import-kit/src/d1/types';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import { loadSnapshot, planRow } from '../../modules/import-kit/src/door/store';
import type { DoorPlanRow, DoorRequest, DoorSnapshot } from '../../modules/import-kit/src/door/types';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity';
import { scrub } from '../privacy';
import { importScope } from './delegated-effects';
import { changedHere } from './kept-rows';
import { classifyPlanEffects, trackerOf } from './plan-policy-effects';

/** The owner's one yes to one reviewed import. Approving imports nothing: it lets the agent run exactly this preview. */
export const importApprovalTool = 'spool.import.allow';
export type HeldImport = { args: { import: string; fingerprint: string; projects: string[]; readers: string }; guard: D1Sql };

const listed = (names: string[], limit = 12) => {
 const shown = names.slice(0, limit), more = names.length - shown.length;
 return new Intl.ListFormat('en', { type: 'conjunction' }).format(more ? [...shown, `${more} more`] : shown);
};
const people = (rows: { name: string; email: string }[]) => listed(rows.map(row => `${row.name || row.email} (${row.email})`), 100);
const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

function contents({ plan }: Readonly<DoorSnapshot>) {
 const native = plan.entries.flatMap(entry => entry.effects.map(effect => ({ kind: effect.targetKind, value: (effect.value as any).native })));
 const of = (kind: string) => native.filter(item => item.kind === kind).map(item => item.value);
 const proposals = (kind: string) => of('import-proposal').filter(item => item.kind === kind).map(item => ({ ...JSON.parse(item.payload), id: item.id, project: item.project }));
 const members = proposals('member'), joining = members.filter(item => item.directory?.state === 'active');
 const projects = [...new Set([...of('project').map(item => item.id), ...[...of('issue'), ...of('event')].map(item => item.project)])].sort() as string[];
 return { of, proposals, members, joining, projects };
}
/** Active members who can open one of these projects: administrators, and people with a grant or a saved one for
 * their next sign-in. Those the import itself brings in or takes out are named apart: it changes nobody who has signed in. */
const circle = (owner: string, projects: string[], changed: string[]): D1Sql => ({
 sql: `FROM spool_members m WHERE m.state='active' AND m.operator_id IS NOT ? AND NOT (m.operator_id IS NULL AND m.id IN (SELECT value FROM json_each(?))) AND (m.role='admin'
   OR m.role IN ('member','read-only') AND EXISTS(SELECT 1 FROM (SELECT member,project FROM spool_project_grants UNION ALL SELECT member,project FROM spool_pending_roster_scopes) g
    WHERE g.member=m.id AND g.project IN (SELECT value FROM json_each(?)))) ORDER BY m.id`,
 params: [owner, JSON.stringify(changed), JSON.stringify(projects)],
});
/** Service accounts whose agent keys read one of these projects. */
const services = (projects: string[]): D1Sql => ({
 sql: `FROM spool_service_accounts a WHERE a.state='active' AND EXISTS(SELECT 1 FROM spool_service_scopes s WHERE s.service=a.id AND s.kind='agent' AND s.project IN (SELECT value FROM json_each(?))) ORDER BY a.id`,
 params: [JSON.stringify(projects)],
});
/** What the yes is about: the reviewed file, its effects and everyone who can read them. `guard` holds the readers to that until each write. */
export async function heldImport(db: ImportDatabase, owner: string, snapshot: Readonly<DoorSnapshot>, effects: string): Promise<HeldImport> {
 const { projects, members } = contents(snapshot), readers = circle(owner, projects, members.map(item => item.id)), keys = services(projects);
 const now = `json_array((SELECT json_group_array(id) FROM (SELECT m.id ${readers.sql})),(SELECT json_group_array(id) FROM (SELECT a.id ${keys.sql})))`;
 const params = [...readers.params!, ...keys.params!];
 const ids = (await db.prepare(`SELECT ${now} AS ids`).bind(...params).first<{ ids: string }>())!.ids;
 return { args: { import: snapshot.id, fingerprint: snapshot.plan.fingerprint, projects, readers: sha256(canonicalJson([effects, ids])) },
  guard: { sql: `${now}=?`, params: [...params, ids] } };
}

async function reviewed(db: D1Database, args: Record<string, unknown>) {
 const saved = await db.prepare('SELECT * FROM ik_door_plans WHERE id=? AND fingerprint=? AND complete=1').bind(args.import, args.fingerprint).first<DoorPlanRow>();
 const owner = await db.prepare(`SELECT o.id,o.display_name FROM oa_bootstrap b JOIN oa_operators o ON o.id=b.claim_id AND o.role='owner' AND o.status='active' WHERE b.singleton=1`)
  .first<{ id: string; display_name: string }>();
 if (!saved || !owner) throw new ToolRefusal('not_found');
 // Reading a reviewed plan needs its place and its owner; no request authority is claimed.
 const request = { options: { database: db, destination: 'spool-owner', ownerPrincipalId: owner.id },
  access: { installationId: saved.installation_id, namespace: saved.namespace } } as unknown as DoorRequest;
 try {
  const snapshot = await loadSnapshot(request, await planRow(request, saved.id)), effects = await classifyPlanEffects(db, snapshot);
  const held = await heldImport(db, owner.id, snapshot, effects.binding);
  if (held.args.readers !== args.readers || canonicalJson(held.args.projects) !== canonicalJson(args.projects)) throw new ToolRefusal('import_destination_changed');
  return { snapshot, owner, effects };
 } catch (error) {
  if (error instanceof DoorError) throw new ToolRefusal(error.code);
  throw error;
 }
}

async function describe(db: D1Database, args: Record<string, unknown>) {
 const { snapshot, owner } = await reviewed(db, args), { plan, namespace } = snapshot, { of, proposals, members, joining, projects } = contents(snapshot);
 const names = new Map([...(await db.prepare('SELECT id,name FROM projects WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(projects)).all<{ id: string; name: string }>()).results,
  ...of('project')].map(item => [item.id, scrub(item.name)]));
 const readers = circle(owner.id, projects, members.map(item => item.id));
 const already = (await db.prepare(`SELECT m.name,m.email ${readers.sql}`).bind(...readers.params!).all<{ name: string; email: string }>()).results;
 // An import takes sign-in only from people an earlier one brought in and who have not signed in since.
 const waiting = new Set((await db.prepare('SELECT member FROM spool_pending_roster_members WHERE member IN (SELECT value FROM json_each(?))')
  .bind(JSON.stringify(members.map(item => item.id))).all<{ member: string }>()).results.map(row => row.member));
 const reading = joining.filter(item => item.role !== 'billing'), billing = joining.filter(item => item.role === 'billing');
 const leaving = members.filter(item => item.directory && item.directory.state !== 'active' && waiting.has(item.id));
 const rules = proposals('alert').map(item => scrub(String(item.name)) + (names.has(item.project) ? ` (${names.get(item.project)})` : ''));
 const readable = services(projects);
 const keys = (await db.prepare(`SELECT a.name ${readable.sql}`).bind(...readable.params!).all<{ name: string }>()).results.map(row => scrub(row.name));
 // Read from the reviewed plan, so the request reads the same while its import is under way.
 const updated = plan.entries.flatMap(entry => entry.effects).filter(effect => effect.targetKind === 'issue' && effect.expectedRevision !== undefined).length, added = of('issue').length - updated;
 const kept = plan.entries.filter(entry => entry.source.kind === 'issues' && changedHere(entry.rejection)).length;
 return {
  target: { id: snapshot.id, name: `${trackerOf(plan.mappingVersion)} ${namespace.slice(namespace.indexOf(':') + 1)}` },
  items: [
   `Bring in ${count(of('issue').length, 'error')} with ${count(of('event').length, 'saved occurrence')}${projects.length ? `, in ${count(projects.length, 'project')}: ${listed(projects.map(id => names.get(id) ?? id))}` : ''}`,
   ...updated ? [`${count(added, 'error')} ${added === 1 ? 'is' : 'are'} new. ${count(updated, 'error')} already here ${updated === 1 ? 'gets' : 'get'} the newer state, priority and counts; comments and assignees stay`] : [],
   ...kept ? [`${count(kept, 'error')} your team decided about ${kept === 1 ? 'stays' : 'stay'} as edited here`] : [],
   'Saved errors can hold details of your customers, such as names and addresses',
   `Can be read by ${already.length ? `${owner.display_name} (owner) and ${people(already)}` : `${owner.display_name} (owner)`}`,
   ...keys.length ? [`Can be read with the keys of these service accounts: ${listed(keys)}`] : [],
   ...reading.length ? [`These people can also sign in and read the projects they had: ${people(reading)}. No mail goes to them`] : [],
   ...billing.length ? [`These people can sign in for billing and read no errors: ${people(billing)}`] : [],
   ...leaving.length ? [`These people can no longer sign in: ${people(leaving)}`] : [],
   rules.length ? `No alert rule comes on. ${count(rules.length, 'rule')} ${rules.length === 1 ? 'arrives' : 'arrive'} switched off: ${listed(rules)}. You switch them on in Settings` : 'No alert rule comes on',
   'This yes covers every step of this one import, until this request runs out. Another file, a changed policy or a change in who can read it is asked again',
   'You can undo the import in Settings, Data & archive, Business imports',
  ],
 };
}

export function importApprovalTools(db: D1Database): ToolDefinition[] {
 return [{
  name: importApprovalTool, title: 'Allow an import of past errors', description: 'Ask the owner to allow one reviewed import.', exposure: 'invoke', scope: importScope, readOnly: false,
  // The projects are named by their identifiers, so erasing one also finds this request.
  inputSchema: { type: 'object', additionalProperties: false, required: ['import', 'fingerprint', 'projects', 'readers'],
   properties: { import: { type: 'string' }, fingerprint: { type: 'string' }, projects: { type: 'array', items: { type: 'string' } }, readers: { type: 'string' } } },
  outputSchema: { type: 'object' }, classes: ['standard', 'sensitive', 'access'], clauses: ['BASE-AGENT-007', 'BASE-AGENT-011'],
  classify: async args => (await reviewed(db, args)).effects.classes,
  authority: async () => null,
  summary: args => describe(db, args),
  run: async args => { await reviewed(db, args); return { result: { allowed: true } }; },
 }];
}

// The same agent under the same consent and policy, about the same file, effects and readers.
const same = `json_extract(saved,'$.tool')='${importApprovalTool}' AND json_extract(saved,'$.principal.agent.id')=? AND json_extract(saved,'$.principal.consent') IS ?
 AND json_extract(saved,'$.revision') IS ? AND json_extract(saved,'$.args.import')=? AND json_extract(saved,'$.args.fingerprint')=? AND json_extract(saved,'$.args.readers')=?`;
const about = (principal: Principal, { args }: HeldImport, revision: number | null) =>
 [principal.agent.id, principal.consent ?? null, revision, args.import, args.fingerprint, args.readers];

/** The yes this agent holds for this import under this policy, with what the day had counted when it was asked. */
export async function importYes(rt: Runtime, principal: Principal, held: HeldImport, revision: number | null) {
 const row = await rt.options.db.prepare(`SELECT id,approvals,saved FROM agent_door_approvals WHERE state='executed' AND ${same}
   AND json_extract(saved,'$.expires_at')>? ORDER BY rowid DESC LIMIT 1`)
  .bind(...about(principal, held, revision), new Date(rt.now()).toISOString()).first<{ id: string; approvals: string; saved: string }>();
 if (!row) return null;
 const saved: SavedApproval = JSON.parse(row.saved);
 return { id: row.id, usage: saved.evidence.usage, by: [...new Set((JSON.parse(row.approvals) as ApprovalMark[]).map(mark => mark.person))],
  covers: (approvers: string[]) => approvalCovers(rt, row.id, saved.decision_id, approvers) };
}

/** One request at a time about the same thing. One that lapsed gives way to a new one; a declined one stays declined. */
export async function importRequestKey(rt: Runtime, principal: Principal, held: HeldImport, revision: number | null) {
 const lapsed = await rt.options.db.prepare(`SELECT count(*) AS n FROM agent_door_approvals WHERE ${same} AND state<>'rejected' AND (state IN ('expired','refused') OR json_extract(saved,'$.expires_at')<=?)`)
  .bind(...about(principal, held, revision), new Date(rt.now()).toISOString()).first<number>('n');
 return `import:${sha256(canonicalJson([held.args, principal.consent ?? null, revision, lapsed]))}`;
}
