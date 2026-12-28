import assert from 'node:assert/strict';
import { freePort } from '../admission-runtime.mjs';
import { signIn } from '../auth.mjs';
import { api } from '../runtimes/harness.mjs';
import { startTestWorker } from '../worker.mjs';

const old = '1.2.0', fixed = '1.9.0', canary = '1.10.0';
const environment = 'production';
const uuid = n => n.toString(16).padStart(32, '0');

async function setOrder(json, root, order, pattern = '*') {
 const policy = { version: 1, order, pattern };
 const { revision } = await json(root + '/release-policy/preview', 'POST', { policy });
 await json(root + '/release-policy', 'PUT', { policy, revision });
}

async function rollout({ json }, id, semver) {
 const project = await json('/api/projects', 'POST', { id, name: id });
 const root = '/api/projects/' + id, dsn = new URL(project.dsn);
 assert.equal(dsn.origin, worker.origin);
 if (semver) await setOrder(json, root, 'semver');
 const send = async (type, item) => {
  const response = await fetch(dsn.origin + '/api' + dsn.pathname + '/envelope/?sentry_version=7&sentry_key=' + dsn.username, {
   method: 'POST', body: ['{}', JSON.stringify({ type }), JSON.stringify(item)].join('\n'),
  });
  assert.equal(response.status, 200);
  return response.json();
 };
 const event = async (n, release, type = 'CartError') => {
  const result = await send('event', { event_id: uuid(n), release, dist: 'web', environment,
   exception: { values: [{ type, value: 'Synthetic cart', stacktrace: {
    frames: [{ filename: 'cart.js', function: type, lineno: 11, in_app: true }],
   } }] } });
  assert.equal(result.id, uuid(n));
 };
 const session = async (n, release) => {
  const result = await send('session', { sid: uuid(n), did: 'synthetic-' + n, status: 'exited',
   started: new Date().toISOString(), attrs: { release, environment } });
  assert.equal(result.sessions.session_stored, 1);
 };

 await event(1, old);
 const [issue] = await json(root + '/issues'), path = root + '/issues/' + issue.id;
 let repair = await json(root + '/repairs', 'POST', { issue: issue.id, link: 'https://example.test/cart/1' });
 // A canary reports a session before the maintenance release is registered.
 await session(1, canary);
 await json(root + '/releases', 'POST', { name: fixed, build: 'web' });
 await json(path, 'PATCH', { state: 'resolved', revision: issue.revision, resolution: 'named', release: fixed });
 const fact = body => json(root + '/repairs/' + repair.id + '/facts', 'POST', { revision: repair.revision, ...body });
 repair = await fact({ fact: 'deployed', release: fixed });
 await json(root + '/artifacts', 'POST', { release: fixed, build: 'web', debugId: 'cart-map',
  map: { version: 3, sources: ['cart.js'], sourcesContent: ['throw new Error()'], names: [], mappings: 'AAAA' } });
 await event(2, fixed, 'OtherError');
 await session(2, fixed);
 await session(3, old);
 await session(4, old);
 repair = await fact({ fact: 'exercised', note: 'Opened the cart' });
 const read = async () => (await json(root + '/repairs?issue=' + issue.id)).repairs[0];
 const summary = () => json(path + '/packet?view=issue');
 assert.equal((await read()).observation.verdict, 'no_recurrence_after_exercise');
 const health = await json(root + '/release-health?environment=' + environment);
 assert.deepEqual(Object.fromEntries(health.rows.map(row => [row.release, row.adoptionShare])),
  { [old]: 0.5, [fixed]: 0.25, [canary]: 0.25 });
 await event(3, old);
 const delayed = await summary();
 assert.deepEqual([delayed.state, delayed.resolution_release, delayed.recurrence.olderRelease], ['resolved', fixed, 1]);
 await event(3, old);
 assert.deepEqual(await summary(), delayed);
 const quiet = await read();
 assert.equal(quiet.observation.verdict, 'no_recurrence_after_exercise');
 assert.deepEqual(quiet.observation.evidence.olderReleaseEvents.events.map(e => e.id), [uuid(3)]);
 return { root, issue, path, event, summary, read, quiet };
}

// Each read closes the observation window at the current time.
function sameObservation(actual, expected) {
 const window = actual.evidence.window;
 assert.ok(window.end >= expected.evidence.window.end);
 assert.deepEqual(actual, { ...expected, evidence: { ...expected.evidence, window: { ...expected.evidence.window, end: window.end } } });
}

const worker = await startTestWorker(await freePort());
try {
 const app = api(worker.origin, await signIn(worker.origin));
 const { root, issue, path, event, summary, read, quiet } = await rollout(app, 'cart-semver', true);
 const control = await rollout(app, 'cart-first-seen', false);
 const foreign = await app.request(control.root + '/repairs?issue=' + issue.id);
 assert.equal(foreign.status, 404);
 await foreign.body?.cancel();

 await event(4, undefined);
 const unknown = (await read()).observation, unknownPacket = await app.json(path + '/packet');
 assert.equal((await summary()).state, 'resolved');
 assert.equal((await app.json(path + '/impact')).releases.noReleaseEvents, 1);
 await event(5, canary);
 const reopened = await summary();
 assert.deepEqual([reopened.state, reopened.attention.kind, reopened.attention.payload.release.name], ['open', 'regression', canary]);
 await event(5, canary);
 await event(6, old);
 const latest = await summary();
 assert.deepEqual([latest.last_release, latest.count, latest.recurrence.regressions], [old, 5, 1]);
 assert.deepEqual(latest.attention, reopened.attention);
 const returned = await read();
 assert.deepEqual(returned.facts, quiet.facts);
 assert.deepEqual(returned.snapshot, quiet.snapshot);
 const untouched = await control.read();
 sameObservation(untouched.observation, control.quiet.observation);
 assert.deepEqual(untouched, { ...control.quiet, observation: untouched.observation });
 await control.event(5, canary);
 assert.equal((await control.summary()).state, 'resolved');
 const firstSeen = (await control.read()).observation;
 assert.equal(firstSeen.verdict, 'no_recurrence_after_exercise');
 assert.deepEqual(firstSeen.evidence.olderReleaseEvents.events.map(e => e.release), [old, canary]);

 const decision = observation => ({
  verdict: observation.verdict,
  older: observation.evidence.olderReleaseEvents.events.map(e => e.release),
  recurring: observation.evidence.recurrence.events.map(e => e.release),
 });
 assert.deepEqual([decision(unknown), decision(returned.observation)], [
  { verdict: 'inconclusive', older: [old], recurring: [] },
  { verdict: 'recurred', older: [old, old], recurring: [canary] },
 ]);
 assert.equal(unknownPacket.verification.state, 'inconclusive');
 assert.ok(unknown.reasons.some(reason => reason.code === 'missing_release'));
 const { recurrence } = returned.observation.evidence;
 assert.equal(recurrence.count, 1);
 assert.deepEqual(recurrence.events.map(e => e.id), [uuid(5)]);
 assert.ok(recurrence.events[0].sequence < returned.facts.deployed.sequence, 'the canary registered first');
 assert.equal(reopened.attention.payload.release.build, 'web');
 const packet = await app.json(path + '/packet');
 assert.equal(packet.verification.state, 'recurred');
 sameObservation(packet.repairs[0].observation, returned.observation);
 // A pattern edit cannot erase the exact reopening captured against this repair.
 await setOrder(app.json, root, 'semver', '1.*');
 sameObservation((await read()).observation, returned.observation);
 sameObservation((await app.json(path + '/packet')).repairs[0].observation, returned.observation);
 // An older version first seen late cannot add a second recurrence.
 await event(7, '1.8.0');
 assert.deepEqual(decision((await read()).observation), {
  verdict: 'recurred', older: [old, old, '1.8.0'], recurring: [canary],
 });
 // The audit dates the default window even after multiple policy edits.
 await setOrder(app.json, control.root, 'semver');
 sameObservation((await control.read()).observation, firstSeen);
 await setOrder(app.json, control.root, 'semver', '1.*');
 sameObservation((await control.read()).observation, firstSeen);
 // The first failure on the named repair release is conclusive in either ordering.
 await control.event(7, fixed);
 assert.equal((await control.summary()).attention.payload.release.name, fixed);
 assert.deepEqual(decision((await control.read()).observation), {
  verdict: 'recurred', older: [old, canary], recurring: [fixed],
 });
 // A later rule change must not invent a historical recurrence in 1.8.0.
 await setOrder(app.json, root, 'first_seen');
 const changed = (await read()).observation;
 assert.deepEqual((await summary()).attention, reopened.attention);
 assert.deepEqual(decision(changed), { verdict: 'recurred', older: [old, old], recurring: [canary] });
 assert.deepEqual(changed.evidence.recurrence, recurrence);
 assert.ok(changed.reasons.some(r => r.code === 'release_order_unknown'));
 // A later resolution cannot replace the one in force at capture.
 const resolve = async (issuePath, choice) => app.json(issuePath, 'PATCH', {
  state: 'resolved', revision: (await app.json(issuePath + '/packet')).issue.revision, ...choice,
 });
 await resolve(path, { resolution: 'plain' });
 sameObservation((await read()).observation, changed);
 // Neither an unconditional reopen nor a different boundary proves this repair failed.
 for (const choice of [{ resolution: 'plain' }, { resolution: 'named', release: old }]) {
  const cart = await rollout(app, 'cart-' + choice.resolution, true);
  await resolve(cart.path, choice);
  await cart.event(5, '1.8.0');
  assert.equal((await cart.summary()).recurrence.regressions, 1);
  await setOrder(app.json, cart.root, 'first_seen');
  const ambiguous = (await cart.read()).observation;
  assert.deepEqual(decision(ambiguous), { verdict: 'inconclusive', older: [old], recurring: [] });
  assert.ok(ambiguous.reasons.some(r => r.code === 'release_order_unknown'));
  assert.equal((await app.json(cart.path + '/packet')).verification.state, 'inconclusive');
 }
 console.log('Repair and packet kept the exact regression through retries, late events, policy edits and later triage. Unrelated reopenings remained inconclusive.');
} finally {
 await worker.stop();
}
