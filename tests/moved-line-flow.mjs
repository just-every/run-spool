import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startTestWorker } from './worker.mjs';
import { signIn } from './auth.mjs';
import { archiveRows } from './archive.mjs';
import { freePort } from './admission-runtime.mjs';

const project = 'cedar-lines', base = '/api/projects/' + project;
const identity = fingerprint => createHash('sha256').update(project + ':' + fingerprint).digest('hex');
// What the released 0.7.83 made of the first event of each error below, when every line number counted.
const before = { OwnedError: '2e0fa3cd40aecaad60f66f920d0fc31714512b99f567fe1ecef57fdcd71c6b84', MutedError: '5e93fba023ed113f930de5ab16e3c37644a1fa1bb6f5fa1d9f90182cbaa5b14f' };

async function installation() {
 const worker = await startTestWorker(await freePort()), { origin } = worker, cookie = await signIn(origin);
 const req = (path, method = 'GET', body, headers = {}) => fetch(origin + path, { method, headers: { Origin: origin, Cookie: cookie, Connection: 'close', 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body) });
 const json = async (...args) => { const response = await req(...args), text = await response.text(); assert.ok(response.ok, `${args[0]}: ${response.status} ${text.slice(0, 300)}`); return JSON.parse(text); };
 let serial = 0;
 const sender = async key => {
  const alias = await (await worker.db()).prepare('SELECT id FROM sentry_project_aliases WHERE project=?').bind(project).first('id');
  return async (type, lineno, fn = 'charge', frame = {}) => {
   const event_id = createHash('md5').update(origin + ++serial).digest('hex');
   const event = { event_id, platform: 'python', level: 'error', release: 'cedar@1.0.0', exception: { values: [{ type, value: 'Card refused', stacktrace: { frames: [{ filename: 'app/pay.py', module: 'app.pay', function: fn, lineno, in_app: true, ...frame }] } }] } };
   assert.equal((await req(`/api/${alias}/envelope/?sentry_key=${key}&sentry_version=7`, 'POST', '{}\n{"type":"event"}\n' + JSON.stringify(event), { Cookie: '' })).status, 200);
   return (await (await worker.db()).prepare('SELECT issue FROM events WHERE id=?').bind(event_id).first()).issue;
  };
 };
 return { worker, req, json, sender };
}

/** A known error stays known when its line number moves, also in a store that an earlier release filled. */
export async function movedLineFlow() {
 const [now, next] = await Promise.all([installation(), installation()]);
 try {
  const { json } = now, made = await json('/api/projects', 'POST', { id: project, name: 'Cedar lines' }), send = await now.sender(new URL(made.dsn).username);
  await json(base + '/releases', 'POST', { name: 'cedar@1.0.0', build: 'one' });
  const owned = await send('OwnedError', 10), muted = await send('MutedError', 10), named = async id => (await json(base + '/issues')).find(row => row.id === id);
  await json(`${base}/issues/${owned}/assignment`, 'PATCH', { label: 'Mira Holt', revision: (await named(owned)).revision });
  await json(`${base}/issues/${owned}/comments`, 'POST', { body: 'The bank is told.', revision: (await json(`${base}/issues/${owned}/discussion`)).revision });
  const path = `${base}/issues/${muted}/suppression`, input = { version: (await json(path)).version, suppression: { mode: 'forever', reason: 'Known noise' }, apply: false }, { preview } = await json(path, 'POST', input);
  await json(path, 'POST', { ...input, apply: true, preview });
  const { short_id } = await named(owned), first = await (await now.req('/api/archive')).text();

  assert.equal(await send('OwnedError', 14), owned, 'a known error on another line of its function stays known');
  assert.notEqual(await send('OwnedError', 14, 'refund'), owned, 'the same type in another function is another error');
  const text = async (line, context_line) => send('TextError', line, 'charge', { context_line }), fault = await text(10, '  charge(card)');
  assert.equal(await text(15, 'charge(card)'), fault, 'the failing line moved');
  assert.notEqual(await text(16, 'refund(card)'), fault, 'another line of the same function failed');
  const lambda = await send('UnnamedError', 10, '<lambda>'), shown = await send('ShownError', 10, '<lambda>', { context_line: '  charge(card)' });
  assert.notEqual(await send('UnnamedError', 11, '<lambda>'), lambda, 'without a function name or its text the line is all there is');
  assert.equal(await send('ShownError', 15, '<lambda>', { context_line: 'charge(card)' }), shown, 'without a function name the text of the line says where it is');
  assert.notEqual(await send('ShownError', 15, '<lambda>', { context_line: 'refund(card)' }), shown);

  // The first archive, with the identities and without the routes that 0.7.83 gave these errors.
  const renamed = new Map(), rename = value => [...renamed].reduce((result, [from, to]) => result.replaceAll(from, to), value);
  for (const [id, type] of [[owned, 'OwnedError'], [muted, 'MutedError']]) renamed.set((await (await now.worker.db()).prepare('SELECT fingerprint FROM issues WHERE id=?').bind(id).first()).fingerprint, before[type]).set(id, identity(before[type]));
  const old = await archiveRows(first, (table, row) => table === 'grouping_routes' ? null : JSON.parse(rename(JSON.stringify(row))));
  await next.json('/api/restore', 'POST', old, { 'Content-Type': 'application/x-ndjson', 'X-Confirm-Restore': 'yes' });
  const key = await next.json(base + '/keys', 'POST', { kind: 'ingest', name: 'After the move' }), arrive = await next.sender(key.key ?? key.token ?? key.secret);
  const alarms = async () => (await (await next.worker.db()).prepare('SELECT COUNT(*) n FROM alerts').first()).n, quiet = await alarms();
  for (const line of [10, 14]) for (const type of Object.keys(before)) assert.equal(await arrive(type, line), identity(before[type]), `${type} on line ${line} joins the issue 0.7.83 made of it`);
  const issues = await next.json(base + '/issues'), kept = issues.find(row => row.title.startsWith('OwnedError'));
  assert.equal(issues.length, 2); assert.equal(kept.short_id, short_id); assert.equal(kept.count, 3);
  assert.equal(issues.find(row => row.title.startsWith('MutedError')).state, 'suppressed');
  assert.equal((await next.json(base + '/operator-state')).assignments.find(row => row.issue === kept.id).label, 'Mira Holt');
  assert.deepEqual((await next.json(`${base}/issues/${kept.id}/discussion`)).comments.map(row => row.body), ['The bank is told.']);
  assert.equal(await alarms(), quiet, 'nobody hears of a known error again');
  console.log('GROUP-001 moved line passed: function names, failing lines, unnamed code, and owner, notes, mute, number and silence of issues made by 0.7.83.');
 } finally { await Promise.all([now, next].map(({ worker }) => worker.stop())); }
}
