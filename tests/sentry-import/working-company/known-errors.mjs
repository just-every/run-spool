import assert from 'node:assert/strict';
import { stage, move, nativeProject, nativeIssue } from './stage.mjs';
import { uploadMaps } from './move-day.mjs';
import { capture, projectDetails } from '../../../scripts/fixtures/sentry-working-company/capture.mjs';
import { backlog, fresh } from '../../../scripts/fixtures/sentry-working-company/backlog.mjs';
import { issueRow, wire, eventIdOf, detail } from '../../../scripts/fixtures/sentry-working-company/errors.mjs';
import { sourceMap, debugMeta } from '../../../scripts/fixtures/sentry-working-company/maps.mjs';
import { debugIds } from '../../../scripts/fixtures/sentry-working-company/releases.mjs';
import { scrubbingDraft } from '../../../scripts/sentry-privacy/convert.mjs';
import { saveScrubbing } from '../../../scripts/sentry-privacy.mjs';

const W = 'bookings-web', A = 'bookings-api', M = 'bookings-mobile', day = 86_400_000;
/** The week after a move: what the team had already met stays met, what is new is announced, and nothing hidden before is shown. */
export async function knownErrorsFlow() {
  const now = Date.now(), at = await stage(), errors = backlog(now), pick = (project, n) => errors.find(row => row.project === project && row.n === n);
  const only = [[W, 0], [W, 1], [W, 202], [W, 400], [A, 0], [A, 4], [A, 12], [A, 200], [A, 300], [M, 0], [M, 5]], source = capture(now, { only });
  const arrive = async (project, error, age, name, extra = {}) => {
    const id = eventIdOf(name); assert.equal((await at.send(project, wire(error, age, id, { ...project === W ? debugMeta(W, age) : {}, ...extra }))).status, 200);
    return (await at.rows("SELECT i.id,i.state,i.count,e.payload,(SELECT group_concat(kind) FROM alerts a WHERE a.issue=i.id) alerts FROM events e JOIN issues i ON i.id=e.issue WHERE e.id=?", id))[0];
  };
  try {
    const first = await move(at, source); assert.ok(first.checks.every(check => check.ok));
    const again = await move(at, source); assert.ok(again.plans.every(plan => plan.summary.created === 0 && plan.summary.updated === 0), 'the same files a second time change nothing');
    await at.connect();
    await saveScrubbing({ projects: projectDetails().map(project => ({ source: project.slug, project: nativeProject(project.slug), ...scrubbingDraft(project) })) }, (path, method, body) => at.app.request(path, method, body));
    assert.deepEqual(await uploadMaps(at, sourceMap, debugIds, [...errors, fresh.web]), [201, 201, 201, 201, 201, 201], 'a release that came across before it shipped takes its own build and maps');

    for (const [project, n, age, state] of [[W, 0, 'old', 'open'], [W, 1, 'today', 'open'], [A, 0, 'today', 'open'], [A, 12, 'today', 'open'], [M, 5, 'current', 'open'], [A, 200, 'today', 'suppressed'], [A, 300, 'old', 'resolved'], [W, 202, 'current', 'suppressed']]) {
      const row = await arrive(project, pick(project, n), age, `known ${project} ${n}`);
      assert.deepEqual([row.state, row.alerts, row.count], [state, null, 1], `${project} ${n} from ${age} continues what Sentry held`);
    }
    for (const [project, error] of [[W, fresh.web], [A, fresh.api]]) assert.equal((await arrive(project, error, 'today', `fresh ${project}`)).alerts, 'new_issue', 'a new error is announced, one line from a known one too');
    assert.equal((await arrive(A, pick(A, 300), 'today', 'back again')).alerts, 'regression', 'a fixed error in a later release is a regression');
    const { rows: [listed] } = await at.tool('spool.issues.search', { project: nativeProject(W), q: issueRow(pick(W, 0), now).shortId, status: 'all' });
    assert.equal(listed.imported_issue, nativeIssue(W, issueRow(pick(W, 0), now).id), 'the issue names the imported history it continues');
    const hidden = await arrive(W, pick(W, 1), 'old', 'private', { extra: { card_note: 'CARD-NOTE-CLEAR' }, user: { ip_address: '203.0.113.9' } });
    assert.ok(!hidden.payload.includes('CARD-NOTE-CLEAR') && !hidden.payload.includes('203.0.113.9'), 'what Sentry hid is hidden here');

    // Both addresses received this one; the late copy names it again.
    const twin = pick(A, 4), both = eventIdOf('both'); await arrive(A, twin, 'current', 'both');
    await move(at, capture(now, { only, extraEvents: [{ ...detail(twin, issueRow(twin, now), 'current', now), id: both, eventID: both }] }));
    assert.deepEqual(await at.rows('SELECT historical FROM events WHERE id=?', both), [{ historical: 0 }], 'an event both products received counts once');

    await at.app.schedule(now + 2 * day + 3_600_000);
    assert.equal((await at.rows("SELECT count(*) n FROM issues i JOIN issue_suppressions s ON s.issue=i.id WHERE s.mode='until' AND i.state='suppressed'"))[0].n, 0, 'archived until a date comes back on that date');
    const old = nativeIssue(W, issueRow(pick(W, 400), now).id), found = await at.tool('spool.issues.search', { project: nativeProject(W), q: 'advent', status: 'all' });
    assert.deepEqual(found.rows.map(row => [row.id, row.sentry_count]), [[old, 1874]], 'last year is still found after its event expired');
    console.log('Sentry working week: known, archived, fixed and new errors, the shared event, privacy and last year passed.');
  } finally { await at.app.stop(); }
}
