import type { Bindings } from '../../auth/bindings';
import { ToolRefusal, type ToolContext, type ToolDefinition } from '../../modules/agent-door/index.ts';
import { digest } from '../../modules/agent-door/execution.ts';
import type { EffectPlan } from '../../modules/agent-door/effect-types.ts';
import { projectErasureService } from '../erasure/service';
import { localCredentialId } from './native-authority';
import { erasureCustody } from './erasure-custody';

// These rows belong exclusively to the selected native project. The erasure
// service supplies the deletion closure, including links without foreign keys.
// Refuse a closure outside this projection before requesting an owner decision.
const eraseSurface = 'spool.privacy.erase.revoked-grant-history-hold';
const selected: Record<string, string> = {
 projects: 'id=?',
 credentials: 'project=?',
 spool_project_teams: 'project=?',
 identity_policies: 'project=?',
 short_id_prefixes: 'project=?',
 sentry_project_aliases: 'project=?',
 audit_actor_links: 'project=?',
 spool_native_audit_actors: 'project=?',
 oa_dev_credentials: "credential='credentials' AND id IN (SELECT hash FROM credentials WHERE project=?)",
};

const unavailable = () => new ToolRefusal('erasure_evidence_unavailable');

async function mappedOwner(env: Bindings, ctx: ToolContext) {
 if (ctx.person.role !== 'owner' || !ctx.consent || localCredentialId(ctx.clientId)
  || !ctx.grant?.business || ctx.grant.installation !== env.RER_OWNER_CLAIM_INSTALLATION_ID) throw new ToolRefusal('sponsor_unavailable');
 const row = await env.DB.prepare(`SELECT b.owner_id FROM bs_settings b
  JOIN oa_bootstrap a ON a.singleton=1 JOIN oa_operators o ON o.id=a.claim_id
  WHERE b.singleton=1 AND b.stopped=0 AND b.owner_id IS NOT NULL
   AND json_extract(b.document,'$.business')=? AND json_extract(b.document,'$.sub')=?
   AND o.id=? AND o.status='active' AND o.role='owner'`).bind(ctx.grant.business, ctx.grant.installation, ctx.person.id).first<{ owner_id: string }>();
 if (!row || row.owner_id !== ctx.grant.subject) throw new ToolRefusal('sponsor_unavailable');
 return row.owner_id;
}

async function removal(env: Bindings, args: Record<string, unknown>, ctx: ToolContext) {
 const project = String(args.project);
 const owner = await mappedOwner(env, ctx);
 const erasure = await projectErasureService(env.DB, env.SESSION_SECRET);
 const preview = await erasure.preview('project', { id: project });
 if (preview.planHash !== args.planHash) throw new ToolRefusal('erasure_plan_changed');
 if (preview.hold || preview.blobs || Object.values(preview.audited).some(Boolean)
  || Object.entries(preview.redacted).some(([table, count]) => count && table !== 'audit')
  || Object.keys(preview.deleted).some(table => !Object.hasOwn(selected, table))) throw unavailable();

 // The credential grant ledger is the sole native record of each grant's
 // name, minter and revocation. Archives exclude it, and the audit log keeps
 // only its digest on renaming. A bearer or a name alone cannot recreate it.
 // Closed, named grants give positive evidence without changing a live route.
 const tables = [...Object.keys(preview.deleted).sort(), 'audit'];
 const snapshot = await env.DB.batch<Record<string, unknown>>(tables.map(table => env.DB
  .prepare(`SELECT * FROM ${table} WHERE ${selected[table] ?? 'project=?'} ORDER BY rowid`).bind(project)));
 const records = Object.fromEntries(tables.map((table, i) => [table, snapshot[i].results]));
 for (const [table, rows] of Object.entries(records)) {
  const count = table === 'audit' ? (preview.redacted.audit ?? 0) : preview.deleted[table];
  if (rows.length !== count) throw unavailable();
 }
 const grants = records.credentials ?? [];
 if (grants.some(row => row.revoked === null)) throw unavailable();
 const lost = grants.filter(row => typeof row.name === 'string' && row.name.length > 0).length;
 if (!lost) throw unavailable();
 const effects = [{
  kind: 'remove', retention: 'sole-copy', namedRevokedGrants: lost,
  removingResource: `spool://projects/${encodeURIComponent(project)}/credentials`,
 }];
 return {
  surfaceId: eraseSurface, surface: 'business-tool', operation: 'ordinary', complete: true, effects,
  evidence: {
   project, owner, plan: preview.planHash, deleted: preview.deleted, redacted: preview.redacted,
   contentDigest: await digest(records), custody: await erasureCustody(env.DB, ctx, project),
  },
 } satisfies EffectPlan;
}

const preparedItems = new WeakMap<ToolContext, string[]>();

export function erasureApprovalItems(ctx: ToolContext) {
 const items = preparedItems.get(ctx);
 if (!items && ctx.grant?.catalogue === 'rer-agent-classes/2') throw unavailable();
 return items;
}

async function approvalItems({ evidence }: Awaited<ReturnType<typeof removal>>) {
 const removed = Object.values(evidence.deleted).reduce((sum, n) => sum + n, 0);
 const total = { credentials: evidence.deleted.credentials, audit: evidence.redacted.audit ?? 0 };
 return [
  'Even if you approve this request, you must erase the project yourself. Use “Erase this project” in project Settings.',
  `Erasing this project permanently deletes ${removed} rows, including ${total.credentials} revoked grant ${total.credentials === 1 ? 'record' : 'records'}.`,
  'Native archives exclude each grant’s name, issuing authority and revocation history.',
  `Erasure redacts project references in ${total.audit} audit ${total.audit === 1 ? 'entry' : 'entries'} and retires related agent records.`,
  `Native erasure plan ${evidence.plan}`, `Loss evidence ${await digest(evidence)}`,
 ];
}

export function erasureEffectProducer(env: Bindings, tool: ToolDefinition) {
 if (tool.readOnly) {
  tool.effectPolicy = {
   surfaces: [tool.name],
   async prepare(args, ctx) {
    const owner = await mappedOwner(env, ctx);
    return {
     surfaceId: tool.name, surface: 'business-tool', operation: 'ordinary', complete: true,
     effects: [{kind:'internal'}], evidence: {project: String(args.project), owner},
    };
   },
   async execute(args, ctx, fence) {
    const preview = await tool.run(args, ctx);
    if (!await env.DB.prepare('SELECT 1 WHERE '+fence.sql).bind(...fence.values).first()) throw unavailable();
    return preview;
   },
  };
  return;
 }
 tool.effectPolicy = {
  surfaces: [eraseSurface],
  async prepare(args, ctx) {
   const plan = await removal(env, args, ctx);
   // The owner sees the exact counts and evidence collected for this admission.
   preparedItems.set(ctx, await approvalItems(plan));
   return plan;
  },
  async execute() {
   // A deleting receipt itself authorizes later native continuations. Those steps
   // collect newly attached rows, so opening the job would exceed the reviewed plan.
   throw new ToolRefusal('erasure_commit_fence_unavailable');
  },
 };
}
