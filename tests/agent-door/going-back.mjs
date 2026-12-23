import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { agentRuntime } from './runtime.mjs';

const run = promisify(execFile), md5 = text => createHash('md5').update(text).digest('hex');

export async function goingBack() {
 const app = await agentRuntime(), folder = await mkdtemp(join(tmpdir(), 'going-back-'));
 try { await returnJourney(app, folder); } finally { await Promise.all([app.stop(), rm(folder, { recursive: true, force: true })]); }
}

// What an unmodified Sentry SDK sends: a server error with everything on it, a browser error, a message and a busy error.
const sent = [
 { platform: 'python', level: 'fatal', release: 'harbor@2.0.0', environment: 'live', server_name: 'till-1', transaction: 'POST /pay', fingerprint: ['{{ default }}', 'till'], sdk: { name: 'sentry.python', version: '2.72.0' },
  exception: { values: [{ type: 'KeyError', value: 'rate', stacktrace: { frames: [{ filename: 'rates.py', function: 'load', lineno: 3, in_app: true }] } }, { type: 'PaymentError', value: 'No rate for the order', mechanism: { type: 'django', handled: false },
   stacktrace: { frames: [{ filename: 'shop/views.py', function: 'checkout', lineno: 10, in_app: true }, { filename: 'shop/pay.py', function: 'charge', lineno: 41, in_app: true, pre_context: ['def charge(order):'], context_line: ' return rate(order)', vars: { order: '1042' } }] } }] },
  breadcrumbs: { values: [{ category: 'cart', message: 'Opened the cart', timestamp: 1767225600 }] }, tags: { shop: 'north' }, extra: { attempt: 2 }, contexts: { basket: { size: 3 } }, modules: { django: '5.2' },
  request: { url: 'https://harbor.example/pay', method: 'POST', headers: { Accept: 'text/html' }, cookies: { sid: 'cookie-never-kept' }, data: { note: 'body-never-kept' } }, user: { id: 'person-7', email: ['kim', 'harbor.example'].join('@') } },
 { platform: 'javascript', level: 'error', release: 'harbor-web@1.4.0', dist: 'web-9', environment: 'live', exception: { values: [{ type: 'TypeError', value: 'total is undefined', stacktrace: { frames: [{ filename: 'https://harbor.example/app.js', function: 'render', lineno: 1, colno: 812, in_app: true }] } }] } },
 { platform: 'python', level: 'warning', release: 'harbor@2.0.0', environment: 'live', logentry: { message: 'Stock low for %s', params: ['rope'], formatted: 'Stock low for rope' } },
 ...Array.from({ length: 27 }, () => ({ platform: 'python', level: 'error', release: 'harbor@2.0.0', environment: 'live', exception: { values: [{ type: 'BusyError', value: 'Queue full', stacktrace: { frames: [{ filename: 'shop/queue.py', function: 'push', lineno: 5, in_app: true }] } }] } })),
].map((event, index) => ({ event_id: md5('harbor' + index), ...event }));

/** A company that goes back takes its errors along: the agent reads them, the guide's own script sends them. */
async function returnJourney(app, folder) {
 const [here, there] = await Promise.all([['harbor', 'Harbor shop'], ['returned', 'Sentry stands in']].map(([id, name]) => app.json('/api/projects', 'POST', { id, name })));
 const reach = dsn => { const url = new URL(dsn), at = new URL(app.origin); url.protocol = at.protocol; url.host = at.host; return url; }, from = reach(here.dsn);
 const deliver = async event => { const response = await fetch(`${from.origin}/api${from.pathname}/envelope/?sentry_key=${from.username}&sentry_version=7`, { method: 'POST', body: ['{}', '{"type":"event"}', JSON.stringify(event)].join('\n') }); assert.equal(response.status, 200, await response.text()); };
 const since = Date.now() - 1000;
 await deliver(sent[0]);
 const [paid] = await app.json('/api/projects/harbor/issues'), at = '/api/projects/harbor/issues/' + paid.id, revision = async () => (await app.json(at + '/discussion')).revision;
 await app.json(at + '/assignment', 'PATCH', { label: 'Mira Holt', revision: await revision() });
 await app.json(at + '/comments', 'POST', { body: 'The bank is told.', revision: await revision() });
 await app.json(at, 'PATCH', { state: 'resolved', resolution: 'plain', revision: await revision() });
 await Promise.all(sent.slice(1).map(deliver));
 const native = { version: 1, eventId: 'order-1042', release: 'harbor-till@1', build: 'till-1', environment: 'live', type: 'RangeError', message: 'Bad quantity', breadcrumbs: ['Scanned rope'], frames: [{ file: 'https://harbor.example/till.js', line: 7, column: 11, function: 'scan' }, { file: 'https://harbor.example/till.js', line: 2, column: 0, function: 'main' }] };
 await app.json('/api/projects/harbor/releases', 'POST', { name: native.release, build: native.build });
 const own = await app.request('/api/ingest/harbor', 'POST', native, { Cookie: '', Origin: '', Authorization: 'Bearer ' + here.ingestKey }); assert.equal(own.status, 201, await own.text());

 await app.adopt();
 const pages = [];
 for (let cursor; !pages.length || cursor; cursor = pages.at(-1).next) {
  const answer = await app.call('spool.occurrences.export', { project: 'harbor', since: new Date(since).toISOString(), ...cursor ? { cursor } : {} });
  assert.ok(!answer.isError, JSON.stringify(answer.structuredContent ?? answer).slice(0, 300)); pages.push(answer.structuredContent);
 }
 assert.deepEqual(pages.map(page => page.events.length), [25, 6]);
 const events = pages.flatMap(page => page.events), issues = pages.flatMap(page => page.issues), text = JSON.stringify(pages);
 assert.equal(pages[0].total, 31); assert.equal(new Set(events.map(row => row.id)).size, 31, 'every error once');
 assert.equal(issues.length, 5, 'every issue once');
 const decided = issues.find(row => row.id === paid.id);
 assert.deepEqual([decided.state, decided.owner, decided.notes.map(note => [note.author, note.body])], ['resolved', 'Mira Holt', [['Dana Engineer', 'The bank is told.']]]);
 assert.ok(decided.url.endsWith(paid.id)); assert.deepEqual([pages[0].kept.days, pages[0].kept.held], [90, false]); assert.ok(pages[0].kept.oldest >= since);
 for (const secret of ['cookie-never-kept', 'body-never-kept', 'person-7', 'harbor.example@', 'kim@']) assert.ok(!text.includes(secret), secret);

 // Whole: what the SDK sent, less what is never kept, under the names the SDK gives it.
 const whole = events.find(row => row.id === sent[0].event_id), { cookies: _cookies, data: _data, ...request } = sent[0].request, { user: _user, ...first } = sent[0];
 const { timestamp, ...event } = whole.event;
 assert.equal(timestamp * 1000, whole.received); assert.ok(whole.trimmed.some(note => note.path === 'request.cookies'));
 assert.deepEqual(event, { ...first, request, tags: { shop: 'north', 'spool.issue': decided.short_id } });
 const till = events.find(row => row.id === native.eventId).event;
 assert.match(till.event_id, /^[a-f0-9]{32}$/); assert.deepEqual(till.exception.values[0].stacktrace.frames.map(frame => [frame.function, frame.lineno, frame.colno]), [['main', 2, 1], ['scan', 7, 12]]);

 // The guide's script takes the saved pages to another address of Sentry's SDK. Spool's own stands in for Sentry's here.
 const script = (await readFile(new URL('../../docs/SENTRY-SWITCHING.md', import.meta.url), 'utf8')).match(/```js\n( *\/\/ send\.mjs[^]*?)```/)[1];
 await Promise.all([writeFile(join(folder, 'send.mjs'), script), ...pages.map((page, index) => writeFile(join(folder, `page-${index}.json`), JSON.stringify(page)))]);
 const env = { ...process.env, SENTRY_DSN: reach(there.dsn).href };
 for (const { stdout } of await Promise.all(pages.map((_, index) => run(process.execPath, ['send.mjs', `page-${index}.json`], { cwd: folder, env })))) assert.doesNotMatch(stdout, /refused/);
 const stored = async project => (await (await app.DB).prepare('SELECT id,issue,payload FROM events WHERE project=?').bind(project).all()).results.map(row => ({ ...row, payload: JSON.parse(row.payload) }));
 const [before, after] = await Promise.all([stored('harbor'), stored('returned')]);
 assert.equal(after.length, 31, 'all of them arrive');
 for (const row of before.filter(row => row.payload.sentry)) {
  const arrived = after.find(other => other.id === row.id), { 'spool.issue': _issue, ...tags } = arrived.payload.sentry.tags;
  for (const key of ['type', 'message', 'release', 'build', 'environment', 'frames', 'breadcrumbs']) assert.deepEqual(arrived.payload[key], row.payload[key], key);
  assert.deepEqual(tags, row.payload.sentry.tags); assert.deepEqual(arrived.payload.sentry.exceptions, row.payload.sentry.exceptions);
 }
 assert.equal(new Set(after.map(row => row.issue)).size, new Set(before.map(row => row.issue)).size, 'and group as before');

 const other = await app.call('spool.occurrences.export', { project: 'returned', since, cursor: pages[0].next }); assert.ok(other.isError, 'a cursor belongs to its own read');
 const key = await app.json('/api/projects/harbor/keys', 'POST', { kind: 'agent', name: 'Evidence only' });
 assert.equal((await app.request('/api/projects/harbor/occurrence-export?since=0', 'GET', undefined, { Cookie: '', Authorization: 'Bearer ' + key.key })).status, 403, 'a project key keeps to packets');
 console.log('PROBE going back: 31 errors of 5 issues read in 2 pages, whole, with state, owner and note -> the guide\'s script sends them to an SDK address, where all arrive and group as before');
}
