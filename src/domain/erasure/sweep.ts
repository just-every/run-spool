import { ErasureError } from '../../modules/erasure/index.mjs';
import { erasureCustody, recordStop, type Accepted } from './custody';
import { resumeProjectErasure, stepOwnerErasure } from './service';

// One invocation also pays for the rest of the scheduled run, and D1 admits a
// fixed number of calls per invocation. The next minute carries on from here.
const STEPS = 10;

/** What an agent's accepted erasure must still answer to: see docs/PROJECT-ERASURE.md. */
export type Standing = (accepted: Accepted) => Promise<string | null>;

async function finish(db: D1Database, { id, entity }: { id: string; entity: string }, until: number, secret: string, standing: Standing) {
 for (let step = 0; step < STEPS && Date.now() <= until; step++) {
  if (entity === 'installation-owner') {
   if ((await stepOwnerErasure(db, id, until, secret)).phase === 'complete') return;
  } else {
   const { accepted } = await erasureCustody(db, id), held = accepted && await standing(accepted);
   if (held) return recordStop(db, id, held);
   if ((await resumeProjectErasure(db, id, secret)).phase === 'complete') return;
  }
  await new Promise(resolve => setTimeout(resolve, 0));
 }
}

/** Scheduled continuation finishes accepted jobs without their client. An
 * agent's erasure was approved when it began, so it is not asked for again:
 * only a withdrawn yes holds it, and the receipt then says so. It shares the
 * runtime with requests, so it commits one bounded step at a time
 * and gives waiting requests their turn after each: a local runtime (one
 * thread, D1 in process) answers no other request while the sweep's D1 calls
 * run, and closes a request it has held past its 15-second header timeout. */
export async function continueErasures(db: D1Database, until: number, secret: string, standing: Standing) {
 const open = (await db.prepare("SELECT id,entity FROM rer_erasure_operations WHERE phase<>'complete' ORDER BY requested_at LIMIT 5").all<{ id: string; entity: string }>()).results;
 const failures: unknown[] = [];
 for (const operation of open) {
  try { await finish(db, operation, until, secret, standing); }
  catch (error) {
   // A client or another scheduled invocation owns this step. Its atomic
   // guard keeps the job resumable; the next invocation reads fresh progress.
   if (error instanceof ErasureError && error.code === 'erasure_busy') continue;
   failures.push(error);
   // Only a declared refusal code is safe to show; anything else may quote data.
   if (operation.entity === 'project') await recordStop(db, operation.id, 'step_failed', error instanceof ErasureError ? error.code : undefined).catch(cause => failures.push(cause));
  }
 }
 if (failures.length) throw failures[0];
}
