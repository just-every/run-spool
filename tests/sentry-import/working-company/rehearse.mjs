#!/usr/bin/env node
/** Rehearse the invented company's move: rehearse.mjs week|undo [WRANGLER_JSON] [--plain]. Prints facts and asserts nothing.
 * --plain leaves out the prepared privacy rules and the copied notes, for a build or guide without them. */
import { stage, move } from './stage.mjs';
import { moveDay, compare } from './move-day.mjs';
import { week } from './week.mjs';
import { capture } from '../../../scripts/fixtures/sentry-working-company/capture.mjs';

const [mode = 'week', ...rest] = process.argv.slice(2), plain = rest.includes('--plain'), at = await stage(rest.find(value => !value.startsWith('--')));
const now = Date.now(), count = async () => (await at.rows('SELECT (SELECT count(*) FROM projects) projects,(SELECT count(*) FROM issues) issues,(SELECT count(*) FROM events) events,(SELECT count(*) FROM releases) releases,(SELECT count(*) FROM audit WHERE kind LIKE \'import_%\') links'))[0];
try {
  const before = await count(); let facts;
  if (mode === 'undo') {
    const first = await move(at, capture(now)), moved = await count(), second = await move(at, capture(now)), repeated = await count();
    for (const plan of [...first.plans, ...second.plans].reverse()) await at.door.undo(plan.planId);
    facts = { before, moved, repeated, undone: await count() };
  } else {
    const day = await moveDay(at, now, { privacy: !plain, carryNotes: !plain });
    facts = { move: { parts: day.parts.length, rejected: day.rejected, reconciled: day.reconciled, compared: { ...day.compared, wrong: day.compared.wrong.length, examples: day.compared.wrong.slice(0, 5) } }, rules: at.rules, privacy: at.privacySaved, review: at.privacy?.map(row => row.review), week: await week(at, now) };
  }
  console.log('FACTS ' + JSON.stringify({ seconds: Math.round((Date.now() - now) / 1000), ...facts, ledger: at.ledger }, null, 1));
} finally { await at.app.stop(); }
