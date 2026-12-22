import type { ToolContext } from '../../modules/agent-door/index.ts';

/** The person and agent whose accepted request opened an erasure. */
export type Accepted = { person: { id: string }; agent: ToolContext['agent']; scopes: string[]; clientId?: string; consent?: string | null };
export type Stopped = { reason: string; since: string; detail?: string };

// Why an accepted erasure is not moving, for the person or agent reading its receipt.
const stops: Record<string, string> = {
 agents_paused: 'Agents are stopped. The erasure continues by itself when agents may act again, or an owner can finish it now.',
 agent_revoked: 'The agent that asked for this erasure was revoked. An owner can finish it.',
 consent_revoked: 'The consent this erasure was asked under was revoked. An owner can finish it.',
 sponsor_unavailable: 'The person who asked for this erasure is no longer an active owner. An owner can finish it.',
 policy_blocked: 'Company policy now blocks agents from deleting. The erasure continues by itself when policy allows it, or an owner can finish it now.',
 step_failed: 'The last step failed and changed nothing. The scheduled run tries it again every minute.',
};

/** Private custody of one open project erasure: who accepted it, when an agent
 * asked, and what stopped it, if anything did. */
export async function erasureCustody(db: D1Database, id: string): Promise<{ accepted: Accepted | null; stopped: Stopped | null }> {
 const row = await db.prepare('SELECT principal FROM spool_erasure_agents WHERE operation=?').bind(id).first<{ principal: string }>();
 if (!row) return { accepted: null, stopped: null };
 const { stopped = null, ...accepted } = JSON.parse(row.principal);
 return { accepted: accepted.person ? accepted : null, stopped };
}

/** Keeps the time of the first refusal while the same thing keeps stopping it. */
export async function recordStop(db: D1Database, id: string, reason: string, detail?: string) {
 await db.prepare(`INSERT INTO spool_erasure_agents(operation,principal,actor)
  SELECT id,json_object('stopped',json(?)),'{}' FROM rer_erasure_operations WHERE id=? AND phase<>'complete'
  ON CONFLICT(operation) DO UPDATE SET principal=json_set(principal,'$.stopped',json_extract(excluded.principal,'$.stopped'))
  WHERE json_extract(principal,'$.stopped.reason') IS NOT json_extract(excluded.principal,'$.stopped.reason')`)
  .bind(JSON.stringify({ reason, since: new Date().toISOString(), ...detail ? { detail } : {} } satisfies Stopped), id).run();
}

/** A committed step is progress. A completed erasure keeps only the two ids that
 * say whose receipt it is, so it stays closed to every other agent. */
export async function recordProgress(db: D1Database, id: string, complete: boolean) {
 await db.prepare(complete ? `UPDATE spool_erasure_agents SET actor='{}',
   principal=json_object('person',json_object('id',json_extract(principal,'$.person.id')),'agent',json_object('id',json_extract(principal,'$.agent.id'))) WHERE operation=?`
  : "UPDATE spool_erasure_agents SET principal=json_remove(principal,'$.stopped') WHERE operation=? AND json_type(principal,'$.stopped') IS NOT NULL").bind(id).run();
}

export const stoppedView = (stopped: Stopped | null) => stopped && { ...stopped, message: stops[stopped.reason] };
