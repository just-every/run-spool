import type { ToolContext } from '../../modules/agent-door/index.ts';
import { ErasureError } from '../../modules/erasure/index.mjs';

/** The person and agent whose accepted request opened an erasure. */
export type Accepted = { person: { id: string }; agent: ToolContext['agent']; scopes: string[]; clientId?: string; consent?: string | null };
export type Stopped = { reason: string; since: string; detail?: string };
/** Scheduled runs that began a step and have not finished one since, and when the next may begin. */
export type Tries = { count: number; since: string; at: string; next: string };

// Why an accepted erasure is not moving, for the person or agent reading its receipt.
const stops: Record<string, string> = {
 agents_paused: 'Agents are stopped. The erasure continues by itself when agents may act again, or an owner can finish it now.',
 agent_revoked: 'The agent that asked for this erasure was revoked. An owner can finish it.',
 consent_revoked: 'The consent this erasure was asked under was revoked. An owner can finish it.',
 sponsor_unavailable: 'The person who asked for this erasure is no longer an active owner. An owner can finish it.',
 policy_blocked: 'Company policy now blocks agents from deleting. The erasure continues by itself when policy allows it, or an owner can finish it now.',
 step_failed: 'The last step failed and changed nothing.',
 database_failed: 'The database failed during the last step, so nothing was changed.',
 step_unfinished: 'The last step did not finish and could not say why, as when the database is overloaded. The erasure goes on from the last step that was saved.',
};

/** Private custody of one open project erasure: who accepted it, when an agent
 * asked, and what stopped it, if anything did. */
export async function erasureCustody(db: D1Database, id: string): Promise<{ accepted: Accepted | null; stopped: Stopped | null; tries: Tries | null }> {
 const row = await db.prepare('SELECT principal FROM spool_erasure_agents WHERE operation=?').bind(id).first<{ principal: string }>();
 if (!row) return { accepted: null, stopped: null, tries: null };
 const { stopped = null, tries = null, ...accepted } = JSON.parse(row.principal);
 return { accepted: accepted.person ? accepted : null, stopped, tries };
}

// Minutes until the next scheduled try: a step that overloads the database must leave it alone between tries.
const waits = [2, 4, 8, 16, 32, 60];
/** Saved before a scheduled run's first step. A database that fails cannot save anything
 * afterwards, so the note is already there; a step that commits removes it. */
export async function recordTry(db: D1Database, id: string, tries: Tries | null) {
 const now = Date.now(), at = new Date(now).toISOString(), count = (tries?.count ?? 0) + 1;
 const next = new Date(now + waits[Math.min(count, waits.length) - 1] * 60_000).toISOString();
 await db.prepare(`INSERT INTO spool_erasure_agents(operation,principal,actor)
  SELECT id,json_object('tries',json(?)),'{}' FROM rer_erasure_operations WHERE id=? AND phase<>'complete'
  ON CONFLICT(operation) DO UPDATE SET principal=json_set(principal,'$.tries',json_extract(excluded.principal,'$.tries'))`)
  .bind(JSON.stringify({ count, since: tries?.since ?? at, at, next } satisfies Tries), id).run();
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
  : "UPDATE spool_erasure_agents SET principal=json_remove(principal,'$.stopped','$.tries') WHERE operation=? AND (json_type(principal,'$.stopped') IS NOT NULL OR json_type(principal,'$.tries') IS NOT NULL)").bind(id).run();
}

const failed = ['step_failed', 'database_failed', 'step_unfinished'];
/** What holds it, for its receipt. A step takes seconds, so a try still open after a minute did not finish. */
export function stoppedView(stopped: Stopped | null, tries: Tries | null = null) {
 const unfinished = tries && (tries.count > 1 || Date.now() - Date.parse(tries.at) > 60_000);
 const shown = stopped ?? (unfinished ? { reason: 'step_unfinished', since: tries.since } : null);
 if (!shown) return null;
 const next = failed.includes(shown.reason) && tries ? ` The scheduled run tries it again after ${tries.next}, and waits longer after each failure.` : '';
 return { ...shown, message: stops[shown.reason] + next };
}
/** Whether the database refused or lost a statement, rather than a rule of the erasure. */
export const databaseFailed = (error: unknown) => !(error instanceof ErasureError) && /D1|SQLITE|database/i.test(String((error as Error)?.message ?? error));
