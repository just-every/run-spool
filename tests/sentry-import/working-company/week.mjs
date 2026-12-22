import { nativeProject, nativeIssue, move } from './stage.mjs';
import { uploadMaps } from './move-day.mjs';
import { capture } from '../../../scripts/fixtures/sentry-working-company/capture.mjs';
import { backlog, fresh } from '../../../scripts/fixtures/sentry-working-company/backlog.mjs';
import { issueRow, wire, eventIdOf, detail } from '../../../scripts/fixtures/sentry-working-company/errors.mjs';
import { sourceMap, debugMeta } from '../../../scripts/fixtures/sentry-working-company/maps.mjs';
import { debugIds } from '../../../scripts/fixtures/sentry-working-company/releases.mjs';

const W = 'bookings-web', A = 'bookings-api', M = 'bookings-mobile', day = 86_400_000;
const secrets = { card_note: 'CARD-NOTE-CLEAR', door_code: 'DOOR-CODE-CLEAR', allergy_note: 'ALLERGY-CLEAR', push_phrase: 'PHRASE-CLEAR' };

/** Five working days. Returns plain facts; the reader decides what they mean. */
export async function week(at, now) {
  const errors = backlog(now), pick = (project, n) => errors.find(row => row.project === project && row.n === n), facts = {};
  const alerts = () => at.rows('SELECT kind,count(*) n FROM alerts GROUP BY kind'), queue = async () => (await at.rows("SELECT count(*) n FROM issues i WHERE state='open' AND NOT EXISTS(SELECT 1 FROM audit a WHERE a.project=i.project AND a.kind='import_continued' AND json_extract(a.detail,'$.issue')=i.id)"))[0].n;
  let sent = 0; const id = () => eventIdOf('live', ++sent);
  const arrive = async (project, error, age, extra = {}) => {
    const event = id(), answer = await at.send(project, wire(error, age, event, { ...project === A ? {} : debugMeta(project, age), ...extra }));
    const [row] = await at.rows('SELECT i.id,i.state,i.title,(SELECT group_concat(kind) FROM alerts a WHERE a.issue=i.id) alerts FROM events e JOIN issues i ON i.id=e.issue WHERE e.id=? AND e.historical=0', event);
    return { status: answer.status, reason: answer.body?.reason, event, ...row };
  };
  facts.maps = await uploadMaps(at, sourceMap, debugIds, [...errors, fresh.web, fresh.mobile]);
  facts.queue = { monday: await queue() };

  // Monday: every kind of error they already knew arrives again, from old and new versions.
  const again = [[W, 0, 'old'], [W, 1, 'today'], [W, 2, 'current'], [A, 0, 'old'], [A, 1, 'today'], [A, 12, 'today'], [M, 1, 'current'], [M, 5, 'current']];
  for (const n of [200, 201, 202, 203]) for (const project of [W, A, M]) again.push([project, n, n % 3 ? 'current' : 'old']);
  for (const n of [300, 302]) for (const project of [W, A, M]) again.push([project, n, 'old']); // apps not yet updated
  const known = []; for (const [project, n, age] of again) known.push({ was: errors.find(e => e.project === project && e.n === n).status ?? 'unresolved', project, n, ...await arrive(project, pick(project, n), age) });
  const expected = { unresolved: 'open', ignored: 'suppressed', resolved: 'resolved' };
  facts.known = { sent: known.length, cameBackAsNew: known.filter(row => row.alerts?.includes('new_issue')).map(row => `${row.project} ${row.n}`), wrongState: known.filter(row => row.state !== expected[row.was]).map(row => `${row.project} ${row.n}: ${row.was} -> ${row.state}`) };
  // One error Sentry no longer held an event for, and one fixed error back in today's release.
  facts.noEventLeft = (await arrive(A, pick(A, 31), 'current')).alerts;
  facts.backInToday = (await arrive(A, pick(A, 300), 'today')).alerts;
  // Privacy, with the values Sentry's settings used to hide.
  const leaks = [];
  for (const [project, message] of [[W], [A, 'Guest GST-123456 has no booking'], [M]]) {
    const row = await arrive(project, pick(project, 3), 'current', { extra: secrets, user: { id: '77', email: 'guest@tidewren.example.test', ip_address: '203.0.113.9' }, ...message ? { logentry: { formatted: message } } : {} });
    const [kept] = await at.rows('SELECT payload FROM events WHERE id=?', row.event), asked = { [W]: ['CARD-NOTE-CLEAR', 'DOOR-CODE-CLEAR', '203.0.113.9'], [A]: ['ALLERGY-CLEAR', 'GST-123456', '203.0.113.9'], [M]: ['PHRASE-CLEAR'] }[project];
    leaks.push(...asked.filter(value => kept.payload.includes(value)).map(value => `${project}: ${value}`));
  }
  facts.leaks = leaks;
  // The agent works the open list: read, comment, close one, reopen it.
  const work = pick(A, 24), worked = nativeIssue(A, issueRow(work, now).id), issue = await at.tool('spool.issues.read', { project: nativeProject(A), issue: worked });
  await at.tool('spool.issues.update', { project: nativeProject(A), issue: worked, revision: issue.revision, state: 'resolved', idempotency_key: 'week-close-1' }, 'spool:issues');
  await at.tool('spool.issues.comment', { project: nativeProject(A), issue: worked, body: 'Fixed in 2026.12.3.', idempotency_key: 'week-comment-1' }, 'spool:issues');
  facts.closed = (await at.rows('SELECT state FROM issues WHERE id=?', worked))[0].state;

  // Tuesday: three genuinely new errors, one of them a line away from a known one.
  facts.fresh = []; for (const [project, error] of [[W, fresh.web], [A, fresh.api], [M, fresh.mobile]]) facts.fresh.push((await arrive(project, error, 'today')).alerts);
  // Old versions kept writing to the old address, and one event reached both.
  const both = eventIdOf('both'), late = eventIdOf('late'), twin = pick(A, 4), row = issueRow(twin, now);
  await at.send(A, wire(twin, 'current', both));
  const extraEvents = [both, late].map(key => ({ ...detail(twin, row, 'current', now), id: key, eventID: key }));
  try {
    const second = await move(at, capture(now, { extraEvents }));
    facts.catchUp = { created: second.plans.reduce((sum, plan) => sum + plan.summary.created, 0), sharedEventRows: (await at.rows('SELECT count(*) n FROM events WHERE id=?', both))[0].n, lateEventRows: (await at.rows('SELECT count(*) n FROM events WHERE id=?', late))[0].n, reconciled: second.checks.every(check => check.ok), unexplained: second.checks.flatMap(check => check.sourceIds.filter(row => !['present', 'explained'].includes(row.status))).slice(0, 5) };
  } catch (error) { facts.catchUp = { refused: error.message }; }
  facts.closedAfterCatchUp = (await at.rows('SELECT state FROM issues WHERE id=?', worked))[0].state;

  // Wednesday: what was archived until today is back; the rest stays away.
  await at.app.schedule(now + 2 * day + 3_600_000);
  facts.wednesday = (await at.rows("SELECT i.state,s.mode,count(*) n FROM issues i JOIN issue_suppressions s ON s.issue=i.id WHERE i.algorithm='sentry-import-v1' GROUP BY 1,2"));
  // Thursday: last year's advent voucher, after a night of retention.
  for (const step of [1, 2]) await at.app.schedule(now + 3 * day + step * 60_000);
  const old = pick(W, 400), oldRow = issueRow(old, now), find = async q => (await at.tool('spool.issues.search', { project: nativeProject(W), q, status: 'all' }))?.rows?.length ?? 0;
  const talk = await at.tool('spool.issues.discussion', { project: nativeProject(W), issue: nativeIssue(W, oldRow.id) });
  facts.lastYear = { byWord: await find('advent'), byShortId: await find(oldRow.shortId), title: (await at.rows('SELECT title FROM issues WHERE id=?', nativeIssue(W, oldRow.id)))[0].title, answerThere: JSON.stringify(talk).includes('Staff') };
  // Friday: how often was somebody interrupted?
  facts.alerts = Object.fromEntries((await alerts()).map(row => [row.kind, row.n])); facts.queue.friday = await queue();
  return facts;
}
