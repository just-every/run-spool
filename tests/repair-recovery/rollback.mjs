import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { agentRuntime } from '../agent-door/runtime.mjs';
import { archiveProjection } from '../archive.mjs';
import { journalProof } from './rollback-cli.mjs';

// Run against two emitted Workers. Both versions have the same migration set.
// Keep the bytes from the actual exports, including their source and journal.
const released = process.argv[2], current = 'dist/server/wrangler.json';
assert.ok(released, 'Supply the emitted 0.7.88 Worker config');
const project = 'harbor', root = '/api/projects/' + project, repairs = root + '/repairs';
const link = 'https://review.example/harbor/pull/';
const email = 'example-person@harbor.invalid';
const ids = [randomUUID(), randomUUID()].map(id => id.replaceAll('-', ''));
const fresh = initialBuild => agentRuntime({}, undefined, { initialBuild, mailProvider: 'none' });
async function archive(app) {
 const response = await app.request('/api/archive');
 assert.equal(response.status, 200);
 const copy = await archiveProjection(response);
 for (const name of ['credentials','oa_sessions','oa_operators','spool_native_audit_actors','agent_door_calls']) {
  assert.ok(!Object.hasOwn(copy.data, name));
 }
 return copy;
}
async function restore(app, copy, error) {
 const response = await fetch(app.origin + '/api/restore', {
  method: 'POST', body: copy.text,
  headers: { Origin: app.origin, Cookie: app.cookie, 'Content-Type': 'application/x-ndjson', 'X-Confirm-Restore': 'yes' },
 });
 const result = await response.json();
 assert.equal(response.status, error ? 400 : 200, result.error);
 if (error) assert.equal(result.error, error);
 else assert.equal(result.restored, true);
}
async function agent(app, operation, args) {
 const answer = await app.call('spool.repairs.' + operation, { project, ...args, idempotency_key: randomUUID() });
 assert.ok(!answer.isError, answer._meta?.['com.runeditrun/error']?.code);
 return answer.structuredContent;
}

const app = await fresh(released);
try {
 const { dsn } = await app.json('/api/projects', 'POST', { id: project, name: 'Harbor' });
 const endpoint = new URL(dsn);
 async function send(event_id, user) {
  const response = await app.request('/api' + endpoint.pathname + '/store/?sentry_key=' + endpoint.username + '&sentry_version=7', 'POST',
   { event_id, user, fingerprint: ['harbor'], message: 'Missing berth' }, { Cookie: '' });
  assert.equal(response.status, 200);
  await response.arrayBuffer();
 }
 await send(ids[0]);
 await send(ids[1], { email });
 const [{ id: issue, count }] = await app.json(root + '/issues');
 assert.equal(count, 2);
 const packetPath = root + '/issues/' + issue + '/packet', listPath = repairs + '?issue=' + issue;
 const packet = target => target.json(packetPath);
 await app.adopt();
 const original = await agent(app, 'record', { issue, link: link + '1' });
 const id = original.id;
 await agent(app, 'check', { id, revision: 1, name: 'Original', outcome: 'failed' });
 assert.match(original.recordedBy, /Agent door conformance/);
 assert.equal((await packet(app)).repairs[0].recordedBy, 'owner');
 const old = await archive(app);
 assert.equal(old.data.repairs[0].recorded_by, original.recordedBy);
 assert.deepEqual(JSON.parse(old.data.repairs[0].snapshot_events), [...ids].reverse());
 assert.deepEqual(old.data.events.map(row => row.id).sort(), [...ids].sort());
 await app.restart(current);
 const unverified = 'legacy_unverified', retained = 'retained', gap = 'removed_by_retention';
 // Each snapshot recorded the same two IDs, newest first. Check the entire
 // projection so neither a replacement occurrence nor private details sneak in.
 async function expectSnapshots(target, expected, historical = false) {
  const check = (rows, entries) => {
   assert.deepEqual(rows.map(r => [r.id, r.snapshot.events]), entries.map(([repair, first, second]) =>
    [repair, [{id: ids[1], state: first}, {id: ids[0], state: second}]]));
   assert.ok(rows.every(r => !!r.historical === historical));
  };
  check((await target.json(listPath)).repairs, expected);
  for (const [name, args] of [['repairs.read', {}], ['repairs.read', {id}], ['packets.read', {detail:'summary'}], ['packets.read', {detail:'full'}]]) {
   const result = await target.call('spool.' + name, {project, issue, ...args});
   assert.ok(!result.isError, result._meta?.['com.runeditrun/error']?.code);
   const value = result.structuredContent;
   const listed = args.id ? expected.filter(([repair]) => repair === id) : expected;
   check(value.repairs, args.detail ? listed.slice(0, 3) : listed);
   for (const row of value.repairs) assert.equal(row.recordedBy, row.id === id ? 'agent' : 'owner');
   const serialized = JSON.stringify(value);
   for (const identity of [app.context.agentId, app.context.person.sub, app.context.person.email, 'Dana Engineer', 'Agent door conformance', email]) {
    assert.ok(!serialized.includes(identity), 'private identity in ' + name);
   }
   if (args.detail) {
    assert.ok(Buffer.byteLength(serialized) <= 256 * 1024);
    if (expected.length > 3) {
     const omitted = value.gaps.find(g => g.code === 'repairs_omitted');
     assert.deepEqual([omitted.included, omitted.available], [3, expected.length]);
    }
    if (historical) assert.equal(value.verification.state, 'inconclusive');
   }
  }
 }
 const untouched = [id, unverified, unverified];
 await expectSnapshots(app, [untouched]);
 const upgraded = (await packet(app)).repairs[0];
 assert.equal(upgraded.recordedBy, 'agent');
 assert.equal(upgraded.checks[0].reportedBy, 'agent');
 // Branch the stopped store to isolate the snapshot change from later reports.
 const structuredOnly = await app.withRetainedBuild(current, current, async () => {
  await app.json(repairs, 'POST', { issue, link: link + '2' });
  return archive(app);
 });
 const checkOnly = await app.withRetainedBuild(current, current, async () => {
  await agent(app, 'check', { id, revision: 2, name: 'Follow-up', outcome: 'passed' });
  return archive(app);
 });
 await app.json(repairs + '/' + id + '/facts', 'POST', { revision: 2, fact: 'approved' });
 const factOnly = await archive(app);
 await agent(app, 'check', { id, revision: 3, name: 'Follow-up', outcome: 'passed' });
 const reportsOnly = await archive(app);
 const events = old.data.events.toSorted((a,b) => b.received - a.received);
 const cutoff = events[0].received;
 await app.withRetainedBuild(released, current, async () => {
  const [claim] = (await packet(app)).repairs;
  assert.equal(claim.revision, 4);
  assert.equal(claim.recordedBy, 'owner', '0.7.88 misattributes this agent entry in the packet');
  assert.equal(claim.facts.reportedBy, undefined);
  assert.equal(claim.checks.length, 2);
  assert.ok(claim.checks.every(check => !('reportedBy' in check)));
  // 0.7.88 matches an ordinary later retry by public ID alone.
  assert.equal((await app.json(root + '/retention', 'POST', { cutoff, apply: true })).events, 1);
  const state = async () => (await packet(app)).repairs[0].snapshot.events.find(e => e.id === ids[0]).state;
  assert.equal(await state(), 'removed_by_retention');
  await send(ids[0]);
  assert.equal(await state(), 'retained');
  await app.restart(current);
  assert.equal(await state(), unverified);
  await expectSnapshots(app, [untouched]);
 });
 const newer = await app.json(repairs, 'POST', { issue, link: link + '2' });
 const mixed = await archive(app);
 const before = await packet(app);
 const snapshot = row => JSON.parse(mixed.data.repairs.find(r => r.id === row.id).snapshot_events);
 assert.deepEqual(snapshot(original), [...ids].reverse());
 assert.deepEqual(snapshot(newer), events.map(({ id, occurrence }) => ({ id, occurrence })));
 assert.deepEqual(before.repairs.map(row => [row.id, row.recordedBy, row.revision]), [[newer.id,'owner',1],[id,'agent',4]]);
 const claim = before.repairs[1];
 assert.deepEqual(claim.facts.reportedBy, { approved: 'person' });
 assert.deepEqual(claim.checks.map(c => c.reportedBy), ['agent','agent']);
 for (const value of [app.context.agentId,app.context.person.sub,app.context.person.email,'Dana Engineer','Agent door conformance']) {
  assert.ok(!JSON.stringify(before).includes(value), 'private recorder identity in packet');
 }

 // Read-only downgrade and return. Even the old export can carry rows the
 // same version cannot display or import. Compare every exported domain row.
 await app.restart(released);
 for (const path of [listPath, packetPath]) {
  const response = await app.request(path);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'Storage operation not confirmed');
 }
 const carried = await archive(app);
 assert.ok(isDeepStrictEqual(carried.data, mixed.data), 'release can export all mixed domain rows');
 await app.restart(current);
 assert.deepEqual((await packet(app)).repairs, before.repairs);
 console.log('Same store: old packet loses origin and reporters, structured reads return 503, both repairs survive return.');

 // A read-back failure is not a refusal. Isolate this write from the backups.
 await app.withRetainedBuild(released, current, async () => {
  const path = repairs + '/' + newer.id + '/checks';
  const body = { revision: 1, name: 'Downgraded', outcome: 'failed' };
  const response = await app.request(path, 'POST', body);
  assert.equal(response.status, 503);
  await response.arrayBuffer();
  const retry = await app.request(path, 'POST', body);
  assert.equal(retry.status, 409);
  await retry.arrayBuffer();
  await app.restart(current);
  const [changed, same] = (await packet(app)).repairs;
  assert.deepEqual(same, claim);
  assert.equal(changed.revision, 2);
  assert.deepEqual(changed.checks.map(c => [c.name,c.reportedBy]), [['Downgraded','person']]);
 });
 console.log('Downgraded check: 503 after commit, stale retry 409, one new check on return.');

 // No deletion. The older receipt ties the Worker clock and the newer
 // receipt appears to be in the future. Neither identifies the occurrence.
 await app.withRetainedBuild(released, current, async () => {
  await app.setTime(events[1].received);
  const tied = await app.json(repairs, 'POST', { issue, link: link + '3' });
  assert.equal(tied.created, events[1].received);
  assert.ok(tied.created < events[0].received);
  await app.restart(current);
  await expectSnapshots(app, [[newer.id, retained, retained], untouched, [tied.id, unverified, unverified]]);
 });
 // D1 stamps receipts independently. Skew the Worker clock on a separate
 // branch, so a real later retry predates BOTH repair creation timestamps.
 await app.withRetainedBuild(released, current, async () => {
  const ahead = Date.now() + 120000;
  await app.setTime(ahead);
  const legacy = await app.json(repairs, 'POST', { issue, link: link + '3' });
  await app.restart(current);
  await app.setTime(ahead + 1);
  const exact = await app.json(repairs, 'POST', { issue, link: link + '4' });
  await app.restart(current);
  const legacyRow = [legacy.id, unverified, unverified];
  await expectSnapshots(app, [[exact.id, retained, retained], legacyRow, [newer.id, retained, retained], untouched]);
  assert.equal((await app.json(root + '/retention', 'POST', { cutoff, apply: true })).events, 1);
  const exactGap = [exact.id, retained, gap];
  await expectSnapshots(app, [exactGap, [legacy.id, unverified, gap], [newer.id, retained, gap], [id, unverified, gap]]);
  await send(ids[0]);
  const retried = await packet(app);
  const retry = retried.events.find(row => row.id === ids[0]);
  assert.notEqual(retry.occurrence, events[1].occurrence);
  assert.ok(retry.received < legacy.created && retry.received < exact.created);
  const state = repair => retried.repairs.find(r => r.id === repair.id).snapshot.events.find(e => e.id === retry.id).state;
  assert.ok(retry.received > original.created);
  assert.equal(state(legacy), unverified);
  assert.equal(state(exact), gap);
  const expected = [exactGap, legacyRow, [newer.id, retained, gap], untouched];
  await expectSnapshots(app, expected);
  await app.restart(current);
  await expectSnapshots(app, expected);
  const copy = await archive(app);
  const target = await fresh(current);
  try {
   await restore(target, copy);
   await target.adopt();
   await expectSnapshots(target, expected, true);
   const roundtrip = await archive(target);
   for (const table of ['repairs','repair_checks','events']) assert.deepEqual(roundtrip.data[table], copy.data[table]);
  } finally { await target.stop(); }
 });
 console.log('Agent reads after ID reuse, restart and restore: legacy unverified, exact missing, untouched exact retained.');

 // Remove one occurrence by cutoff and one by explicit end-user erasure.
 const apply = await app.json(root + '/retention', 'POST', { cutoff, apply: true });
 assert.equal(apply.events, 1);
 const expired = await archive(app);
 await restore(app, mixed, 'erasure_epoch');
 const selection = { field: 'email', value: email, action: 'delete_events' };
 const erasure = root + '/end-user-erasure';
 const preview = await app.json(erasure + '/preview', 'POST', selection);
 assert.equal(preview.events.count, 1);
 const receipt = await app.json(erasure + '/confirm', 'POST', { ...selection, planHash: preview.planHash, confirm: 'ERASE USER DATA' });
 assert.equal(receipt.deleted.events, 1);
 const erased = await archive(app);
 assert.equal(erased.data.events.length, 0);
 await restore(app, expired, 'erasure_epoch');
 const states = async target => (await packet(target)).repairs.map(r => r.snapshot.events.map(e => e.state));
 const missing = [[gap,gap],[gap,gap]];
 assert.deepEqual(await states(app), missing);
 await expectSnapshots(app, [[newer.id, gap, gap], [id, gap, gap]]);
 for (const event of ids) await send(event);
 const latest = await archive(app);
 assert.equal(latest.data.events.length, 2);
 for (const event of latest.data.events) {
  assert.ok(event.received > newer.created);
  assert.notEqual(event.occurrence, events.find(e => e.id === event.id).occurrence);
 }
 const reused = [[gap,gap],[unverified,unverified]];
 assert.deepEqual(await states(app), reused);
 await expectSnapshots(app, [[newer.id, gap, gap], untouched]);
 assert.deepEqual(latest.data.repairs, mixed.data.repairs);
 assert.deepEqual(latest.data.repair_checks, mixed.data.repair_checks);
 assert.ok(!latest.text.includes(email));
 console.log('One expiry, one deletion, two ID retries: two exact gaps and two unverified IDs.');

 await journalProof(released, {old, mixed, expired, latest});
 const dest = await fresh(released);
 try {
  const empty = await archive(dest);
  for (const copy of [factOnly, checkOnly, reportsOnly, structuredOnly, mixed, carried]) {
   await restore(dest, copy, 'Invalid repair archive');
   const after = await archive(dest);
   assert.ok(isDeepStrictEqual(after.data, empty.data), 'refusal must not change any exported domain rows');
   assert.equal(after.manifest.sourceIdentity, empty.manifest.sourceIdentity);
   assert.equal(after.manifest.epoch, empty.manifest.epoch);
   assert.deepEqual(after.manifest.journal, empty.manifest.journal);
  }
  // The very same destination can still restore a pre-upgrade backup.
  await restore(dest, old);
  const past = await packet(dest);
  assert.equal(past.repairs[0].recordedBy, 'owner');
  assert.equal(past.events.length, 2);
  await dest.restart(current);
  const restored = await packet(dest);
  assert.deepEqual(restored.repairs.map(r => [r.id,r.revision,r.recordedBy,r.historical]), [[id,2,'agent',true]]);
  assert.equal(restored.repairs[0].facts.approved, null);
  assert.deepEqual(restored.repairs[0].checks.map(c => c.reportedBy), ['unknown']);
  assert.equal(restored.verification.state, 'inconclusive');
  const stale = await archive(dest);
  assert.ok(stale.text.includes(email), 'without the later fence the deleted identity came back');
  assert.deepEqual(stale.data.events, old.data.events);
 } finally { await dest.stop(); }
 console.log('0.7.88: six archive refusals without domain changes. Old backup alone revives both events and loses later work.');

 for (const copy of [mixed, latest]) {
  const target = await fresh(current);
  try {
   await restore(target, copy);
   const restored = await packet(target);
   assert.ok(restored.repairs.every(r => r.historical));
   assert.doesNotMatch(JSON.stringify(restored.repairs), /Agent door conformance|Dana Engineer/);
   assert.equal(restored.verification.state, 'inconclusive');
   assert.match(restored.verification.reason, /Restored history/);
   const [first, second] = restored.repairs;
   assert.equal(first.id, newer.id);
   assert.equal(second.id, id);
   assert.equal(second.recordedBy, 'agent');
   assert.deepEqual(second.facts, claim.facts);
   assert.deepEqual(second.checks.map(c => c.reportedBy), ['unknown','agent']);
   assert.deepEqual(restored.repairs.map(r => r.snapshot), (copy === latest ? await packet(app) : before).repairs.map(r => r.snapshot));
   if (copy === latest) {
    assert.deepEqual(await states(target), reused);
    await restore(target, old, 'erasure_epoch');
   }
   const roundtrip = await archive(target);
   for (const table of ['repairs','repair_checks','events']) assert.deepEqual(roundtrip.data[table], copy.data[table]);
  } finally { await target.stop(); }
 }
 console.log('Candidate restore before and after deletion: history only, later person and agent preserved, old check unknown.');
} finally { await app.stop(); }
