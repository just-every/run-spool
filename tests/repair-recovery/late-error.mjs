import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { freePort } from '../admission-runtime.mjs';
import { browserSignIn, openGate, signIn } from '../auth.mjs';
import { launchBrowser } from '../browser-launch.mjs';
import { api } from '../runtimes/harness.mjs';
import { startTestWorker } from '../worker.mjs';

// Keep the actual bytes before the repair. The client log, independent of
// Spool's release order and receipt times, is the reader's reference.
const old = '3.4.0', fixed = '3.4.1', unseen = '3.3.9';
const id = n => n.toString(16).padStart(32, '0');
function error(n, release, dist, timestamp, type = 'BasketError') {
 return { event_id: id(n), release, dist, environment: 'production', timestamp,
  exception: { values: [{ type, value: 'Basket unavailable', stacktrace: {
   frames: [{ filename: 'basket.js', function: type, lineno: 32, colno: 6, in_app: true }],
  } }] } };
}
function save(...args) {
 const event = error(...args);
 return Buffer.from([{ event_id: event.event_id, sent_at: new Date().toISOString() }, { type: 'event' }, event].map(v => JSON.stringify(v)).join('\n'));
}

// Let the shipped browser SDK set the clock and persist the event offline.
// The retry changes sent_at, so use the saved item as the independent oracle.
async function bufferOffline(browser, dsn) {
 const page = await browser.newPage();
 await page.goto(dsn.origin + '/health');
 await page.addScriptTag({ url: dsn.origin + '/spool-sentry-sdk.js' });
 await page.context().setOffline(true);
 await page.evaluate(({ dsn, event }) => {
  const sdk = window.__SpoolSentrySDK;
  sdk.init({ dsn, defaultIntegrations: false, sendClientReports: false, transport: sdk.makeBrowserOfflineTransport() });
  sdk.captureEvent(event);
 }, { dsn: dsn.href, event: error(3, unseen, 'shop-older') });
 const queue = () => page.evaluate(async () => {
  if (!(await indexedDB.databases()).some(db => db.name === 'sentry-offline')) return;
  return new Promise((resolve, reject) => {
   const open = indexedDB.open('sentry-offline');
   open.onerror = () => reject(open.error);
   open.onsuccess = () => {
    const db = open.result, read = db.transaction('queue').objectStore('queue').getAll();
    read.onerror = () => reject(read.error);
    read.onsuccess = () => { db.close(); resolve(read.result); };
   };
  });
 });
 let saved;
 await expect.poll(async () => (saved = await queue())?.length).toBe(1);
 const item = JSON.parse(saved[0].split('\n')[2]);
 assert.deepEqual([item.event_id, item.release, item.dist], [id(3), unseen, 'shop-older']);
 return {
  at: Math.floor(item.timestamp * 1000),
  async reconnect(exercised) {
   const sent = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/envelope/') && r.request().method() === 'POST');
   await page.context().setOffline(false);
   await page.evaluate(() => window.__SpoolSentrySDK.flush());
   const response = await sent;
   assert.equal(response.status(), 200);
   const bytes = response.request().postDataBuffer();
   const [header, , event] = bytes.toString().split('\n');
   assert.ok(Date.parse(JSON.parse(header).sent_at) >= exercised);
   assert.deepEqual(JSON.parse(event), item);
   assert.deepEqual(await queue(), []);
   await page.close();
   return bytes;
  },
 };
}

const worker = await startTestWorker(await freePort());
let browser;
try {
 const { origin } = worker, owner = api(origin, await signIn(origin));
 const project = 'evening-shop', root = '/api/projects/' + project;
 const dsn = new URL((await owner.json('/api/projects', 'POST', { id: project, name: 'Evening Shop' })).dsn);
 assert.equal(dsn.origin, origin);
 const deliver = async (body, status = 200) => {
  const response = await fetch(origin + '/api' + dsn.pathname + '/envelope/?sentry_version=7&sentry_key=' + dsn.username, { method: 'POST', body });
  assert.equal(response.status, status);
  await response.body?.cancel();
 };
 const savedAt = Date.now() - 3600000, iso = ms => new Date(ms).toISOString();
 await deliver(save(1, old, 'shop-a', (savedAt - 60000) / 1000));
 const delayed = save(2, old, 'shop-a', iso(savedAt));
 browser = await launchBrowser();
 const queued = await bufferOffline(browser, dsn);
 const last = save(4, old, 'shop-a', (savedAt - 180000) / 1000);
 const [issue] = await owner.json(root + '/issues'), path = root + '/issues/' + issue.id;
 let repair = await owner.json(root + '/repairs', 'POST', { issue: issue.id, link: 'https://example.test/shop/repair' });
 await owner.json(root + '/releases', 'POST', { name: fixed, build: 'shop-b' });
 await owner.json(path, 'PATCH', { state: 'resolved', revision: issue.revision, resolution: 'named', release: fixed });
 const fact = body => owner.json(root + '/repairs/' + repair.id + '/facts', 'POST', { revision: repair.revision, ...body });
 repair = await fact({ fact: 'deployed', release: fixed });
 await owner.json(root + '/artifacts', 'POST', { release: fixed, build: 'shop-b', debugId: 'basket-map',
  map: { version: 3, sources: ['basket.js'], names: [], mappings: 'AAAA' } });
 await deliver(save(5, fixed, 'shop-b', Date.now() / 1000, 'OtherError'));
 repair = await fact({ fact: 'exercised', note: 'Opened basket after reopening' });
 const start = repair.observation.evidence.window.start;
 assert.ok(savedAt < start && queued.at < start && start <= repair.facts.exercised.at);
 assert.equal((await owner.json(path + '/events')).total, 1);
 assert.equal(repair.observation.verdict, 'no_recurrence_after_exercise');
 await deliver(delayed);

 // An independent session follows the occurrence through replay and restart.
 const { json } = api(origin, await signIn(origin, { bootstrap: false }));
 const list = () => json(path + '/events');
 const read = async () => {
  const packet = await json(path + '/packet');
  const observation = (await json(root + '/repairs?issue=' + issue.id)).repairs[0].observation;
  assert.equal(packet.verification.state, observation.verdict);
  // Each read closes its own window. The later read must cover the first.
  const prior = packet.repairs[0].observation;
  const end = observation.evidence.window.end;
  assert.equal(prior.evidence.window.start, start);
  assert.ok(prior.evidence.window.end >= start && end >= prior.evidence.window.end);
  assert.deepEqual(observation, { ...prior, evidence: { ...prior.evidence, window: { start, end } } });
  return { packet, ...observation };
 };
 const [late] = (await list()).rows;
 assert.ok(late.received >= repair.facts.exercised.at);
 for (const [filter, expected] of [['after', id(2)], ['before', id(1)]]) {
  const filtered = await json(path + '/events?' + new URLSearchParams({ q: filter + ':' + iso(start) }));
  assert.deepEqual(filtered.rows.map(row => row.id), [expected], 'dates still filter receipts');
 }
 const exported = async () => (await json(root + '/occurrence-export?since=' + start)).events.filter(e => e.issue === issue.id);
 const [copy] = await exported();
 assert.equal(copy.event.timestamp, savedAt / 1000, 'export must keep the SDK time across the repair boundary');
 assert.deepEqual([copy.received, copy.reportedAt, copy.event.release, copy.event.dist], [late.received, savedAt, old, 'shop-a']);
 assert.deepEqual([late.id, late.reportedAt, late.build], [id(2), savedAt, 'shop-a']);
 assert.ok(!('reportedAt' in copy.event), 'internal metadata stays outside the wire payload');
 const quiet = await read();
 assert.equal(quiet.packet.issue.state, 'resolved');
 assert.equal(quiet.verdict, 'no_recurrence_after_exercise');
 assert.deepEqual(quiet.evidence.olderReleaseEvents.events.map(e => [e.id, e.release, e.build, e.reportedAt, e.received]),
  [[id(2), old, 'shop-a', savedAt, late.received]]);
 await worker.restart();
 await deliver(delayed);
 assert.deepEqual((await list()).rows[0], late);
 assert.equal((await read()).packet.issue.count, 2);
 const firstSeenLate = await queued.reconnect(repair.facts.exercised.at);
 const ambiguous = await read();
 assert.equal(ambiguous.packet.issue.attention.payload.release.name, unseen, 'first-seen reopening rule is unchanged');
 assert.equal(ambiguous.packet.releaseHistory.last.registration, 'auto_created');
 assert.equal(ambiguous.verdict, 'inconclusive');
 assert.ok(ambiguous.reasons.some(reason => reason.code === 'event_time_conflict'));
 assert.equal(ambiguous.evidence.recurrence.count, 0);
 const [conflict] = ambiguous.evidence.timeConflicts.events;
 assert.ok(conflict.received >= repair.facts.exercised.at);
 console.log('Client', iso(queued.at), 'registered', iso(start), 'exercised', iso(repair.facts.exercised.at),
  'received', iso(conflict.received), conflict.release, conflict.build, ambiguous.verdict);
 assert.deepEqual(ambiguous.evidence.timeConflicts.events.map(e => [e.id, e.release, e.build, e.reportedAt]),
  [[id(3), unseen, 'shop-older', queued.at]]);
 await deliver(firstSeenLate);
 const retry = firstSeenLate.toString().split('\n');
 retry[0] = JSON.stringify({ ...JSON.parse(retry[0]), sent_at: iso(Date.now()) });
 await deliver(retry.join('\n'));
 assert.deepEqual((await read()).evidence.timeConflicts, ambiguous.evidence.timeConflicts);

 const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
 await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
 await openGate(context, origin);
 const page = await context.newPage();
 await browserSignIn(page, origin);
 const href = event => origin + '/projects/' + project + '/issues/' + issue.id + '?' + new URLSearchParams({ event: event.id, occurrence: event.occurrence });
 await page.goto(href(late));
 const selected = page.locator('.metadata[data-event-id="' + late.id + '"]');
 await selected.waitFor();
 const verdict = page.locator('.repairs .verdict');
 await verdict.getByText('Verdict: Inconclusive', { exact: true }).waitFor();
 assert.ok((await verdict.innerText()).includes(unseen));
 assert.equal(await page.locator('.issue .attention-badge').innerText(), 'Reopening report · ' + unseen);
 const eventLink = async row => {
  const link = verdict.getByRole('link', { name: row.id, exact: true });
  const url = new URL(await link.getAttribute('href'), origin);
  assert.equal(url.href, href(row));
  return link;
 };
 await eventLink(late);
 await eventLink(conflict);
 for (const time of [savedAt, late.received]) assert.equal(await selected.locator('time[datetime="' + iso(time) + '"]').count(), 1);
 assert.match(await selected.locator('..').innerText(), /^Received .*Client time/);
 assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
 const freshAt = Date.now(), fresh = save(6, fixed, 'shop-b', freshAt / 1000);
 await deliver(fresh);
 await deliver(fresh);
 await deliver(last);
 const returned = await read();
 assert.equal(returned.verdict, 'recurred');
 assert.equal(returned.evidence.recurrence.count, 1);
 assert.deepEqual(returned.evidence.recurrence.events.map(e => [e.id, e.release, e.build, e.reportedAt]), [[id(6), fixed, 'shop-b', freshAt]]);
 console.log('Fresh', iso(freshAt), fixed, 'shop-b', returned.verdict, 'recurrences', returned.evidence.recurrence.count);
 assert.deepEqual(returned.evidence.timeConflicts, ambiguous.evidence.timeConflicts);
 assert.deepEqual(returned.packet.issue.attention, ambiguous.packet.issue.attention);
 assert.equal(returned.packet.releaseHistory.last.name, old);
 assert.deepEqual((await json(path + '/occurrences')).rows.map(e => [e.id, e.reportedAt]),
  [[id(4), savedAt - 180000], [id(6), freshAt], [id(3), queued.at], [id(2), savedAt], [id(1), savedAt - 60000]]);
 await page.reload();
 await selected.waitFor();
 await verdict.getByText('Verdict: Recurred', { exact: true }).waitFor();
 assert.ok((await verdict.innerText()).includes('shop-b'));
 await (await eventLink(returned.evidence.recurrence.events[0])).click();
 await page.locator('.metadata[data-event-id="' + id(6) + '"]').waitFor();
 assert.match(await page.locator('.issue-summary').innerText(), /3\.4\.1 · production · Build shop-b/);
 assert.equal(await page.locator('.issue .attention-badge').innerText(), 'Reopening report · ' + unseen);
 await page.getByRole('button', { name: 'Latest', exact: true }).click();
 await page.locator('.metadata[data-event-id="' + id(4) + '"]').waitFor();

 // Even a recent client time cannot promote an older release to the fix.
 await deliver(save(7, old, 'shop-a', Date.now() / 1000));
 const oldTab = await read();
 assert.deepEqual(oldTab.evidence.recurrence, returned.evidence.recurrence);
 assert.equal(oldTab.evidence.olderReleaseEvents.count, 3);

 // Missing and malformed claims never borrow sent_at, a receipt or a release.
 for (const time of [undefined, '2026-02-30T16:30:00Z', '2026-01-03T12:00:00', 'bad clock', -1, Date.now()]) {
  await deliver(save(10 + (await list()).total, undefined, undefined, time));
  const { packet } = await read();
  assert.equal(packet.events[0].reportedAt, null);
  assert.equal(packet.events[0].release, null);
  assert.equal(packet.releaseHistory.last, null);
  const copy = (await exported()).at(-1);
  assert.equal(copy.reportedAt, null);
  assert.equal(copy.event.timestamp, copy.received / 1000);
  assert.equal(copy.event.release, undefined);
 }
 const [unknown] = (await list()).rows;
 await page.goto(href(unknown));
 const unplaced = page.locator('.metadata[data-event-id="' + unknown.id + '"]');
 assert.match(await unplaced.innerText(), /Client time unknown/);
 assert.equal(await page.locator('.issue-summary .metadata').first().innerText(), 'Occurrence shown · No release · production · No build supplied');
 await context.close();
 // A device ahead of receipt is another conflict. It cannot cancel a
 // supported recurrence or add a second one.
 const ahead = new Date(Date.now() + 86400000).toISOString();
 await deliver(save(30, fixed, 'shop-b', ahead));
 const skew = await read();
 assert.equal(skew.verdict, 'recurred');
 assert.deepEqual(skew.evidence.recurrence, returned.evidence.recurrence);
 assert.deepEqual(skew.evidence.timeConflicts.events.map(e => e.id), [id(3), id(30)]);
 for (const [n, timestamp, ms] of [
  [40, 1.001, 1001], [41, 1.00199, 1001],
  [42, '2024-03-01T00:15:06.123456+05:30', Date.UTC(2024, 1, 29, 18, 45, 6, 123)],
 ]) {
  await deliver(save(n, old, 'shop-a', timestamp));
  assert.equal((await list()).rows[0].reportedAt, ms);
 }
 await deliver(save(2, old, 'shop-a', iso(freshAt)), 409);
 assert.deepEqual((await list()).rows.find(row => row.id === late.id), late);
 console.log('Delayed SDK events kept both clocks and builds. Replay was inert, conflicting chronology inconclusive, and one fresh failure recurred.');
} finally {
 try { await browser?.close(); } finally { await worker.stop(); }
}
