import { ErasureError } from '../../modules/erasure/index.mjs';
import { databaseFailed, erasureCustody, recordProgress, recordStop, recordTry, type Accepted } from './custody';
import { resumeProjectErasure, stepOwnerErasure } from './service';

// One invocation also pays for the rest of the scheduled run, and D1 admits a
// fixed number of calls per invocation. The next minute carries on from here.
const STEPS = 10;

/** What an agent's accepted erasure must still answer to: see docs/PROJECT-ERASURE.md. */
export type Standing = (accepted: Accepted) => Promise<string | null>;

async function finish(db: D1Database, { id, entity }: { id: string; entity: string }, until: number, secret: string, standing: Standing) {
 for (let step = 0; step < STEPS && Date.now() <= until; step++) {
  const { accepted, tries } = await erasureCustody(db, id), held = accepted && await standing(accepted);
  if (held) return recordStop(db, id, held);
  if (step === 0) await recordTry(db, id, tries);
  if (entity === 'installation-owner') {
   const { phase } = await stepOwnerErasure(db, id, until, secret);
   if (step === 0 || phase === 'complete') await recordProgress(db, id, false);
   if (phase === 'complete') return;
  } else if ((await resumeProjectErasure(db, id, secret)).phase === 'complete') return;
  await new Promise(resolve => setTimeout(resolve, 0));
 }
}

/** Scheduled continuation finishes accepted jobs without their client. An
 * agent's erasure was approved when it began, so it is not asked for again:
 * only a withdrawn yes holds it, and the receipt then says so. It shares the
 * runtime with requests, so it commits one bounded step at a time
 * and gives waiting requests their turn after each: a local runtime (one
 * thread, D1 in process) answers no other request while the sweep's D1 calls
 * run, and closes a request it has held past its 15-second header timeout.
 * After a failure it waits longer each time, so a failing step never keeps the
 * database from everyone else. */
export async function continueErasures(db: D1Database, until: number, secret: string, standing: Standing) {
 const open = (await db.prepare(`SELECT o.id,o.entity FROM rer_erasure_operations o LEFT JOIN spool_erasure_agents a ON a.operation=o.id
  WHERE o.phase<>'complete' AND coalesce(json_extract(a.principal,'$.tries.next'),'')<=? ORDER BY o.requested_at LIMIT 5`).bind(new Date().toISOString()).all<{ id: string; entity: string }>()).results;
 const failures: unknown[] = [];
 for (const operation of open) {
  try { await finish(db, operation, until, secret, standing); }
  catch (error) {
   // A client or another scheduled invocation owns this step. Its atomic
   // guard keeps the job resumable; the next invocation reads fresh progress.
   if (error instanceof ErasureError && error.code === 'erasure_busy') continue;
   failures.push(error);
   // The try saved before the step stands even if this cannot be saved either.
   // Only a declared refusal code is safe to show; anything else may quote data.
   if (operation.entity === 'project') await recordStop(db, operation.id, databaseFailed(error) ? 'database_failed' : 'step_failed', error instanceof ErasureError ? error.code : undefined).catch(cause => failures.push(cause));
  }
 }
 if (failures.length) throw failures[0];
}
