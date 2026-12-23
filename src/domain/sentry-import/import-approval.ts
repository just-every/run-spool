import { ToolRefusal, type ToolDefinition } from '../../modules/agent-door/index.ts';
import { approvalCovers } from '../../modules/agent-door/dispatch-approval.ts';
import type { Runtime } from '../../modules/agent-door/types.ts';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import { loadSnapshot, planRow } from '../../modules/import-kit/src/door/store';
import type { DoorPlanRow, DoorRequest } from '../../modules/import-kit/src/door/types';
import { scrub } from '../privacy';
import { importScope } from './delegated-effects';
import { classifyPlanEffects, trackerOf } from './plan-policy-effects';

/** The owner's one yes to one reviewed import. Approving imports nothing: it lets the agent run exactly this preview. */
export const importApprovalTool = 'spool.import.allow';
export type HeldImport = { plan: string; fingerprint: string; binding: string };

const listed = (names: string[], limit = 12) => {
 const shown = names.slice(0, limit), more = names.length - shown.length;
 return new Intl.ListFormat('en', { type: 'conjunction' }).format(more ? [...shown, `${more} more`] : shown);
};
const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

async function reviewed(db: D1Database, args: Record<string, unknown>) {
 const saved = await db.prepare('SELECT * FROM ik_door_plans WHERE id=? AND fingerprint=? AND complete=1').bind(args.import, args.fingerprint).first<DoorPlanRow>();
 const owner = await db.prepare(`SELECT o.id,o.display_name FROM oa_bootstrap b JOIN oa_operators o ON o.id=b.claim_id AND o.role='owner' AND o.status='active' WHERE b.singleton=1`)
  .first<{ id: string; display_name: string }>();
 if (!saved || !owner) throw new ToolRefusal('not_found');
 // Reading a reviewed plan needs its place and its owner; no request authority is claimed.
 const request = { options: { database: db, destination: 'spool-owner', ownerPrincipalId: owner.id },
  access: { installationId: saved.installation_id, namespace: saved.namespace } } as unknown as DoorRequest;
 try {
  const snapshot = await loadSnapshot(request, await planRow(request, saved.id));
  return { snapshot, owner, effects: await classifyPlanEffects(db, snapshot) };
 } catch (error) {
  if (error instanceof DoorError) throw new ToolRefusal(error.code);
  throw error;
 }
}

/** Active members who can open one of these projects: administrators, and people with a grant or a saved one for their next sign-in. */
async function readers(db: D1Database, owner: string, projects: string[]) {
 const { results } = await db.prepare(`SELECT m.name,m.email FROM spool_members m WHERE m.state='active' AND m.operator_id IS NOT ? AND (m.role='admin'
   OR m.role IN ('member','read-only') AND EXISTS(SELECT 1 FROM (SELECT member,project FROM spool_project_grants UNION ALL SELECT member,project FROM spool_pending_roster_scopes) g
    WHERE g.member=m.id AND g.project IN (SELECT value FROM json_each(?)))) ORDER BY m.name,m.email`).bind(owner, JSON.stringify(projects)).all<{ name: string; email: string }>();
 return results;
}

async function describe(db: D1Database, args: Record<string, unknown>) {
 const { snapshot, owner } = await reviewed(db, args), { plan, namespace } = snapshot;
 const native = plan.entries.flatMap(entry => entry.effects.map(effect => ({ kind: effect.targetKind, value: (effect.value as any).native })));
 const of = (kind: string) => native.filter(item => item.kind === kind).map(item => item.value);
 const proposals = (kind: string) => of('import-proposal').filter(item => item.kind === kind).map(item => JSON.parse(item.payload));
 const projects = [...new Set([...of('project').map(item => item.id), ...[...of('issue'), ...of('event')].map(item => item.project)])] as string[];
 const names = new Map([...(await db.prepare('SELECT id,name FROM projects WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(projects)).all<{ id: string; name: string }>()).results,
  ...of('project')].map(item => [item.id, scrub(item.name)]));
 const person = (item: { name: string; email: string }) => `${item.name || item.email} (${item.email})`;
 const joining = proposals('member').filter(item => item.directory?.state === 'active'), joins = new Set(joining.map(item => item.email));
 const already = (await readers(db, owner.id, projects)).filter(item => !joins.has(item.email));
 const rules = proposals('alert').map(item => scrub(String(item.name)));
 return {
  target: { id: snapshot.id, name: `${trackerOf(plan.mappingVersion)} ${namespace.slice(namespace.indexOf(':') + 1)}` },
  items: [
   `Bring in ${count(of('issue').length, 'error')} with ${count(of('event').length, 'saved occurrence')}${projects.length ? `, in ${count(projects.length, 'project')}: ${listed(projects.map(id => names.get(id) ?? id))}` : ''}`,
   `Can be read by ${listed([`${owner.display_name} (owner)`, ...already.map(person)])}`,
   ...joining.length ? [`These people can sign in from then on and read the projects they had: ${listed(joining.map(person), 50)}`] : [],
   rules.length ? `No alert rule comes on. ${count(rules.length, 'rule')} ${rules.length === 1 ? 'arrives' : 'arrive'} switched off: ${listed(rules)}. You switch them on in Settings` : 'No alert rule comes on',
   'This yes covers every step of this one import. Another file, or a change in who can read it, is asked again',
  ],
  standing: true as const,
 };
}

export function importApprovalTools(db: D1Database): ToolDefinition[] {
 return [{
  name: importApprovalTool, title: 'Import past errors', description: 'Ask the owner to allow one reviewed import.', exposure: 'invoke', scope: importScope, readOnly: false,
  inputSchema: { type: 'object', additionalProperties: false, required: ['import', 'fingerprint'], properties: { import: { type: 'string' }, fingerprint: { type: 'string' } } },
  outputSchema: { type: 'object' }, classes: ['standard', 'sensitive', 'access'], clauses: ['BASE-AGENT-007', 'BASE-AGENT-011'],
  classify: async args => (await reviewed(db, args)).effects.classes,
  authority: async () => null,
  summary: args => describe(db, args),
  // The binding names the file, its effects and everyone they reach, as they stood when the owner agreed.
  run: async args => ({ result: { binding: (await reviewed(db, args)).effects.binding } }),
 }];
}

const asked = `json_extract(saved,'$.tool')='${importApprovalTool}' AND json_extract(saved,'$.principal.agent.id')=? AND json_extract(saved,'$.args.import')=?`;

/** The decision that lets this agent run this import now, under the policy it was asked under. */
export async function importAllowed(rt: Runtime, agent: string, held: HeldImport, revision: number | null, approvers: string[]) {
 const row = await rt.options.db.prepare(`SELECT id,approvals,json_extract(saved,'$.decision_id') AS decision FROM agent_door_approvals WHERE state='executed' AND ${asked}
   AND json_extract(saved,'$.args.fingerprint')=? AND json_extract(saved,'$.revision') IS ? AND json_extract(result,'$.result.binding')=? AND json_extract(saved,'$.expires_at')>?
   ORDER BY rowid DESC LIMIT 1`).bind(agent, held.plan, held.fingerprint, revision, held.binding, new Date(rt.now()).toISOString()).first<{ id: string; approvals: string; decision: string }>();
 if (!row || !await approvalCovers(rt, row.id, row.decision, approvers)) return null;
 return { id: row.id, by: [...new Set((JSON.parse(row.approvals) as { person: string }[]).map(mark => mark.person))] };
}

/** One request per reviewed import, policy and circle of readers. One that lapsed gives way to a new one; a declined one stays declined. */
export async function importRequestKey(rt: Runtime, agent: string, held: HeldImport, revision: number | null) {
 const lapsed = await rt.options.db.prepare(`SELECT count(*) AS n FROM agent_door_approvals WHERE ${asked} AND state<>'rejected' AND (state IN ('expired','refused') OR json_extract(saved,'$.expires_at')<=?)`)
  .bind(agent, held.plan, new Date(rt.now()).toISOString()).first<number>('n');
 return `import:${held.plan}:${held.binding.slice(0, 16)}:${revision}:${lapsed}`;
}
