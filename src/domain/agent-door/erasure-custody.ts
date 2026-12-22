import { relatedDecisions, ToolRefusal, type AgentDoorOptions, type ToolContext } from '../../modules/agent-door/index.ts';
import { readNativeApproval } from '../../modules/agent-door/native-approval-read.ts';
import { digest } from '../../modules/agent-door/execution.ts';
import { targetIdentity } from '../../modules/import-kit/src/d1/erasure-index.ts';
import { mentions, projectAgentArtifacts } from './artifact-map.mjs';

// These are the decision identifiers used by the native retirement map. An
// approval and its own changing bookkeeping do not predate the request. Every
// other selected row (including previous decisions for the project) is bound.
const decisionColumn: Record<string, string> = {
 agent_door_calls: 'decision_id',
 agent_door_audit: 'id',
 agent_door_approvals: "json_extract(saved,'$.decision_id')",
 agent_door_reviews: "json_extract(saved,'$.decision_id')",
 agent_door_events: "json_extract(event,'$.decision_id')",
 agent_door_usage: 'decision_id',
};

export async function erasureCustody(db: D1Database, ctx: ToolContext, project: string) {
 const subjects = JSON.stringify([project, `spool://projects/${encodeURIComponent(project)}`]);
 const policyMention = mentions('agent_door_state', ['envelope', 'local_document']);
 const uncertain = db.prepare(`SELECT 1 WHERE
  EXISTS(SELECT 1 FROM agent_door_state WHERE ${policyMention})
  OR EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND (name GLOB 'rer_portability_snap_*' OR name GLOB 'rer_portability_stage_*'))
  OR EXISTS(SELECT 1 FROM rer_portability_jobs)
  OR EXISTS(SELECT 1 FROM ik_d1_plan_index WHERE target_identity=?2)
  OR EXISTS(SELECT 1 FROM audit WHERE project IS NULL AND detail='{"erasure":"pending"}')`)
  .bind(subjects, targetIdentity('spool-owner', 'project', project));

 const tables = projectAgentArtifacts.artifacts.flatMap(item => 'match' in item && item.match ? [{ table: item.table, match: item.match }] : []);
 const { ids: decisions } = await relatedDecisions(db, projectAgentArtifacts, { values: subjects });
 const queries = tables.map(({ table, match }) => {
  const decision = decisionColumn[table];
  if (!decision) throw new ToolRefusal('erasure_evidence_unavailable');
  return db.prepare(`WITH this_request AS (
   SELECT id FROM agent_door_audit WHERE agent=?3 AND json_extract(row,'$.tool')='spool.privacy.erase'
    AND json_extract(row,'$.idempotency_key')=?4
   UNION SELECT decision_id FROM agent_door_calls WHERE agent=?3 AND key=?4
  ) SELECT * FROM ${table} WHERE (${match.sql})
    AND NOT EXISTS (SELECT 1 FROM this_request WHERE this_request.id=${table === 'agent_door_audit' ? table + '.' : ''}${decision})
    ORDER BY rowid`).bind(subjects, decisions, ctx.agent.id, ctx.idempotencyKey);
 });
 const [external, ...history] = await db.batch([uncertain, ...queries]);
 if (external.results.length) throw new ToolRefusal('erasure_evidence_unavailable');
 const rows = Object.fromEntries(tables.map(({ table }, i) => [table, history[i].results]));
 return { historyDigest: await digest(rows), historyCounts: Object.fromEntries(Object.entries(rows).map(([table, items]) => [table, items.length])) };
}

// The erasure request expires with the agent grant. Both owner answers must
// still describe the same native loss, including a No which never runs the tool.
// Call this only for the native approval answer request. The door authenticates
// the person, revision and summary before it asks for this decision authority.
export function erasureAnswerOptions(options: AgentDoorOptions, approval: string): AgentDoorOptions {
 const authority = options.effectAuthority;
 if (!authority) return options;
 return { ...options, async effectAuthority(business, installation) {
  const current = await authority(business, installation);
  if (!current) return null;
  const row = await options.db.prepare(`SELECT saved FROM agent_door_approvals WHERE id=? AND state='pending'
   AND json_extract(saved,'$.tool')='spool.privacy.erase' AND json_type(saved,'$.evidence.effect')='object'`)
   .bind(approval).first<{saved: string}>();
  if (!row) return current;
  const saved = JSON.parse(row.saved);
  const runtime = {options, tools:options.tools, now:options.now ?? Date.now};
  const projection = await readNativeApproval(runtime, {
   approval, decision:saved.decision_id, business, manager:saved.principal.agent.id, owner:current.owner,
  });
  if (projection?.state !== 'pending') return null;
  const guard = current.guard;
  return {...current, guard:{
   sql:`(${guard.sql}) AND EXISTS (SELECT 1 FROM agent_door_approvals a
    JOIN agent_door_audit d ON d.id=json_extract(a.saved,'$.decision_id')
    JOIN agent_door_calls c ON c.decision_id=d.id AND c.agent=d.agent
    WHERE a.id=? AND a.saved=? AND a.state='pending' AND a.approvals='[]' AND a.result IS NULL
    AND c.key=json_extract(a.saved,'$.claimKey') AND c.digest=json_extract(a.saved,'$.digest') AND c.state='pending'
    AND json_extract(d.row,'$.approval.id')=a.id AND json_extract(d.row,'$.tombstone') IS NULL
    AND json_extract(d.evidence,'$.effect')=json_extract(a.saved,'$.evidence.effect'))`,
   values:[...guard.values,approval,row.saved],
  }};
 }};
}
