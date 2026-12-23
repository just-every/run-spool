import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { admissionRuntime } from '../admission-runtime.mjs';
import { signIn } from '../auth.mjs';
import { startTestWorker } from '../worker.mjs';
import { largeOrganization } from '../../scripts/fixtures/sentry-organization.mjs';
import { exportCapture, splitBundle, MAX_PART_BYTES } from '../../scripts/sentry-export.mjs';
import { sentryDoorClient, sentryImportCli } from '../../scripts/sentry-import.mjs';

const shared = 'payments@1.0.0', retired = 'billing@1.0.0', added = 'payments@2.0.0';
const credential = 'synthetic-private-fixture-value';
const rows = (bundle, kind) => bundle.collections.filter(c => c.kind === kind).flatMap(c => c.pages.flatMap(p => p.response));

// The second release listing loses two versions, including one owned by three
// projects. Its new, backdated version would occupy an already held sequence
// if numbered from this listing alone. All issue and event details are synthetic.
export function catchupCaptures() {
  const next = largeOrganization({ eventsFor: issue => Number(issue.id) < 9160 });
  const initial = structuredClone(next);
  for (const collection of initial.collections) {
    if (collection.kind === 'issues') for (const page of collection.responses) {
      // The first import stands for one made before issues kept Sentry's short ID and total.
      page.body = JSON.stringify(JSON.parse(page.body).filter(issue => Number(issue.id) < 9008).map(({ shortId, count, ...issue }) => issue));
    }
    if (collection.kind === 'events') {
      collection.responses = collection.responses.filter(page => Number(JSON.parse(page.body).groupID) < 9004);
      // Issue 9002's earlier event, in the project's newest release: the recapture
      // adds its latest event in an older release and keeps this one.
      for (const page of collection.responses) {
        const event = JSON.parse(page.body);
        if (event.groupID !== '9002') continue;
        const eventID = 'f'.repeat(32), issue = initial.collections.filter(c => c.kind === 'issues').flatMap(c => c.responses.flatMap(r => JSON.parse(r.body))).find(i => i.id === '9002');
        page.url = page.url.replace(event.eventID, eventID);
        page.body = JSON.stringify({ ...event, eventID, dateCreated: issue.firstSeen });
      }
    }
  }
  initial.collections = initial.collections.filter(collection => collection.responses.length);
  const seedPage = initial.collections.find(c => c.kind === 'releases').responses[0];
  const releases = JSON.parse(seedPage.body);
  const projects = releases.slice(0, 4).map(r => r.projects[0]);
  releases[0] = { ...releases[0], version: shared, projects: projects.slice(0, 3) };
  releases[3] = { ...releases[3], version: retired, dateCreated: initial.window.end };
  seedPage.body = JSON.stringify(releases);
  const nextPage = next.collections.find(c => c.kind === 'releases').responses[0];
  nextPage.body = JSON.stringify([...releases.filter(r => ![shared, retired].includes(r.version)),
    { ...releases[0], version: added, projects, dateCreated: initial.window.start }]);

  for (const c of next.collections) {
    if (c.kind === 'issues') for (const page of c.responses) {
      const issues = JSON.parse(page.body).filter(issue => Number(issue.id) < 9160);
      for (const issue of issues) {
        // On a resolved issue distinguish the source's explicit release from the event.
        if (issue.id === '9001') issue.lastRelease = { version: added };
      }
      page.body = JSON.stringify(issues);
    }
    if (c.kind === 'events') for (const page of c.responses) {
      const event = JSON.parse(page.body), index = Number(event.groupID) - 9000;
      if (index < 3) event.release = { version: shared };
      if (index === 3) event.release = { version: retired };
      if (index >= 8 && index <= 11) event.release = { version: added };
      if (index >= 43 && index < 62) { delete event.entries[0].data.values[0].stacktrace; delete event.entries[0].data.values[0].rawStacktrace; }
      if (index === 0) {
        event._meta = { request: { data: {
          password: { '': { rem: [['password', 'x']] } },
          token: { '': { rem: [['@password:filter', 's', 0, 10]], chunks: [
            { type: 'redaction', text: '[Filtered]', rule_id: '@password:filter', remark: 's' },
          ] } },
        } } };
        event.extra = { password: credential, reflection: credential };
      }
      page.body = JSON.stringify(event);
    }
  }
  return { initial, next };
}

function exportEvents(capture) {
  const result = exportCapture(capture);
  assert.ok(!JSON.stringify(result).includes(credential), 'removed event values and their reflections never reach the bundle or receipt');
  for (const field of ['password', 'reflection']) {
    assert.ok(result.receipt.redactions.some(row => row.path.endsWith('/extra/' + field)), 'event redaction is accounted for');
  }

  // A string or original value in _meta can still be a real credential. Its
  // reflection as a field name cannot be removed without changing the record.
  const page = capture.collections.find(c => c.kind === 'events').responses[0];
  const original = page.body, event = JSON.parse(original);
  event.extra = { [credential]: 'value' };
  event._meta = { request: { data: { token: { '': { val: credential } } } } };
  page.body = JSON.stringify(event);
  try {
    assert.throws(() => exportCapture(capture), /reflected_credential_key/);
  } finally {
    page.body = original;
  }
  return result.bundle;
}

/** A newer capture over issues people worked on: it reaches every issue nobody decided about, and no other. */
export async function editedCatchup() {
  const worker = await admissionRuntime({}, { hostedMail: true });
  const scratch = await mkdtemp(join(tmpdir(), 'spool-edited-catchup-'));
  try {
    const cookie = await signIn(worker.origin, { emailLink: true });
    const request = (path, method = 'GET', value) => worker.call(path, value, { Cookie: cookie }, method);
    const json = async (path, method, value) => { const response = await request(path, method, value); assert.ok(response.ok, `${method ?? 'GET'} ${path}: HTTP ${response.status}`); return response.json(); };
    const base = JSON.parse(await readFile(new URL('../fixtures/sentry/organization.json', import.meta.url), 'utf8'));
    const taken = ['untouched', 'comment', 'assignee', 'retention', 'live', 'stateback', 'lapse'], kept = ['state', 'priority', 'archive', 'resolved'];
    const cases = [...taken, ...kept], day = 86_400_000, now = Date.now(), iso = ms => new Date(ms).toISOString();
    const page = (bundle, kind) => bundle.collections.find(c => c.kind === kind).pages[0];
    const [issue] = page(base, 'issues').response, [event] = page(base, 'events').response;
    page(base, 'events').response = cases.map((name, index) => {
      const own = structuredClone(event), [value] = own.entries[0].data.values;
      Object.assign(value, { type: name + 'Error', value: 'failed ' + name });
      for (const stack of [value.stacktrace, value.rawStacktrace]) stack.frames[0].function = 'run' + name;
      // Only the retention case is older than the project keeps events.
      return { ...own, eventID: String(index + 10).padStart(32, 'a'), groupID: String(600 + index), dateCreated: iso(now - (name === 'retention' ? 100 : 5) * day) };
    });
    page(base, 'issues').response = cases.map((name, index) => {
      const at = page(base, 'events').response[index].dateCreated;
      return { ...issue, id: String(600 + index), shortId: 'WEB-' + index, title: name, firstSeen: at, lastSeen: at, priority: 'medium',
        ...name === 'lapse' ? { status: 'ignored', statusDetails: { ignoreUntil: iso(now + day) } } : {} };
    });
    const next = structuredClone(base);
    for (const row of page(next, 'issues').response) Object.assign(row, { title: row.title + ' newer', status: 'resolved', statusDetails: {}, priority: 'low' });
    process.env.SPOOL_EDITED_SESSION = cookie;
    const file = join(scratch, 'organization.json');
    const cli = (action, ...args) => sentryImportCli([action, '--endpoint', worker.origin, '--session-env', 'SPOOL_EDITED_SESSION', ...args]);
    const preview = async (bundle, ...flags) => { await writeFile(file, JSON.stringify(bundle), { mode: 0o600 }); return cli('dry-run', '--file', file, ...flags); };
    const on = (action, plan, ...args) => cli(action, '--organization', 'fixture-org', '--plan', plan.planId, ...args);
    const apply = plan => on('apply', plan, '--fingerprint', plan.fingerprint);
    const first = await preview(base);
    assert.deepEqual([first.rejected, first.kept], [[], []]);
    await apply(first);
    const [project] = await json('/api/projects');
    const imported = async () => new Map((await json(`/api/projects/${project.id}/issues`)).filter(row => row.algorithm === 'sentry-import-v1').map(row => [row.title.split(' ')[0], row]));
    const ids = new Map([...await imported()].map(([name, row]) => [name, row.id]));
    const at = name => `/api/projects/${project.id}/issues/${ids.get(name)}`;
    const decide = async (name, state) => json(at(name), 'PATCH', { state, revision: (await imported()).get(name).revision });
    const comment = async (name, body) => json(at(name) + '/comments', 'POST', { body, revision: (await imported()).get(name).revision });

    await comment('comment', 'Looking into this');
    await json(at('assignee') + '/assignment', 'PATCH', { revision: 1, label: 'Ada' });
    await decide('state', 'acknowledged');
    await decide('stateback', 'acknowledged'); await decide('stateback', 'open');
    await decide('resolved', 'resolved');
    await json(at('priority') + '/priority', 'PUT', { priority: 'high', version: (await json(at('priority') + '/priority')).version });
    const archive = { version: (await json(at('archive') + '/suppression')).version, suppression: { mode: 'forever', reason: 'Known noise' } };
    await json(at('archive') + '/suppression', 'POST', { ...archive, apply: true, preview: (await json(at('archive') + '/suppression', 'POST', { ...archive, apply: false })).preview });
    const { dsn } = await json(`/api/projects/${project.id}/keys`, 'POST', { kind: 'ingest' }), key = new URL(dsn);
    const live = { event_id: 'b'.repeat(32), release: 'web@1.0.0', dist: 'build-1', exception: { values: [{ type: 'liveError', value: 'failed live',
      stacktrace: { frames: [{ filename: 'src/checkout.ts', lineno: 12, colno: 3, function: 'runlive', in_app: true }] } }] } };
    const sent = await fetch(`${worker.origin}/api${key.pathname}/envelope/?sentry_key=${key.username}&sentry_version=7`, { method: 'POST',
      body: [{ event_id: live.event_id }, { type: 'event' }, live].map(row => JSON.stringify(row)).join('\n') });
    assert.equal(sent.status, 200);
    // The nightly run removes the old event and ends the archive whose time is up.
    for (const later of [0, 60_000]) await worker.schedule(now + 2 * day + later);
    const worked = await imported();
    assert.equal(worked.get('retention').count, 0);
    assert.equal(worked.get('lapse').state, 'open');
    assert.equal(worked.get('retention').revision, 1, 'the clean-up decides nothing');
    for (const name of ['comment', 'assignee', 'stateback', 'lapse', ...kept]) assert.ok(worked.get(name).revision > 1, name + ' was worked on');

    // Someone who decides between the preview and the apply still wins, whatever the preview said.
    const early = await preview(next, '--catchup');
    assert.deepEqual(early.kept.map(row => row.label).sort(), kept.map(name => name + ' newer').sort());
    await decide('comment', 'acknowledged');
    await assert.rejects(apply(early), error => error.status === 409);
    assert.equal((await imported()).get('comment').state, 'acknowledged', 'a decision made after the preview is not written over');
    await on('undo', early);
    await decide('comment', 'open');

    const before = await imported(), plan = await preview(next, '--catchup');
    assert.deepEqual(plan.rejected, [], 'a row that stays as people left it is not called rejected');
    assert.deepEqual(plan.kept.map(row => row.label).sort(), kept.map(name => name + ' newer').sort());
    assert.ok(plan.kept.every(row => row.reasonCode === 'kept_as_edited_here' && row.reason.startsWith('Kept as edited here')));
    assert.deepEqual([plan.counts.rejected, plan.counts.kept, plan.recordCounts.rejected], [0, kept.length, 0]);
    await apply(plan);
    const after = await imported();
    for (const name of taken) {
      assert.deepEqual([after.get(name).title, after.get(name).state], [name + ' newer', 'resolved'], name + ' takes the newer source state');
      assert.equal(after.get(name).count, worked.get(name).count, 'the count stays the events held here');
      if (before.get(name).revision > 1) assert.ok(after.get(name).revision > before.get(name).revision, 'a page still showing the older issue cannot decide over the newer one');
    }
    for (const name of kept) assert.deepEqual(after.get(name), before.get(name), name + ' stays as people decided');
    assert.equal((await json(at('priority') + '/priority')).priority, 'high');
    assert.equal(await worker.DB.prepare('SELECT label FROM issue_assignments WHERE issue=?').bind(ids.get('assignee')).first('label'), 'Ada', 'the assignee stays');
    assert.equal((await json(at('comment') + '/discussion')).comments[0].body, 'Looking into this', 'the comment stays');

    const report = await on('reconcile', plan), status = kind => report.sourceIds.filter(row => row.status === kind);
    assert.deepEqual(status('kept_as_edited_here').map(row => row.kind), kept.map(() => 'issues'));
    assert.deepEqual(status('mismatched').map(row => row.kind), ['events'], 'only the event the clean-up removed is missing');
    assert.equal(report.counts.kept, kept.length);

    // The archive holding these rows moves to an empty installation.
    const saved = await (await request('/api/archive')).text(), target = await startTestWorker(15526);
    try {
      const restored = await fetch(target.origin + '/api/restore', { method: 'POST', body: saved,
        headers: { Origin: target.origin, Cookie: await signIn(target.origin), 'X-Confirm-Restore': 'yes', 'Content-Type': 'application/x-ndjson' } });
      assert.equal(restored.status, 200, 'an archive with updated issues restores');
    } finally { await target.stop(); }

    // Undo puts every row back, and refuses once someone worked on what it would take away.
    await on('undo', plan);
    assert.deepEqual(await imported(), before, 'undo restores each issue as people left it');
    await assert.rejects(on('undo', first), error => error.status === 409);
    const again = await preview(next, '--catchup');
    assert.equal(again.kept.length, kept.length);
    await apply(again);
    await comment('live', 'Seen again');
    await assert.rejects(on('undo', again), error => error.status === 409, 'undo would lose this comment');
    assert.equal((await imported()).get('live').title, 'live newer');
    console.log('Edited catch-up: a comment, an assignee, the nightly clean-up, a live event and a decision taken back let the newer source state in; state, resolution, archive and priority set here stay; undo restores all of it.');
  } finally { await worker.close(); await rm(scratch, { recursive: true, force: true }); delete process.env.SPOOL_EDITED_SESSION; }
}

async function releaseSequences(json, project) {
  const releases = await json(`/api/projects/${project.id}/releases`);
  return new Map(releases.map(row => [row.name, row.seq]));
}

export async function partsCatchup({ origin, cookie, cli, json, scratch }, captures = catchupCaptures()) {
  const seed = exportCapture(captures.initial).bundle, next = exportEvents(captures.next);
  const organization = seed.organization.slug, plans = [];
  const parts = splitBundle(next, { partBytes: 1024 * 1024 });
  assert.ok(parts.length > 2 && parts.every(part => Buffer.byteLength(JSON.stringify(part)) <= MAX_PART_BYTES), 'the large capture is cut into bounded parts');
  const before = (await json('/api/projects')).map(project => project.id);
  async function apply(part) {
    const file = join(scratch, `large-part-${plans.length}.json`);
    await writeFile(file, JSON.stringify(part), { mode: 0o600 });
    const plan = await cli('dry-run', '--file', file, ...plans.length ? ['--catchup'] : []);
    assert.deepEqual(plan.rejected, [], 'each part plans with no refusal');
    assert.equal((await cli('apply', '--organization', organization, '--plan', plan.planId, '--fingerprint', plan.fingerprint)).job.state, 'completed');
    plans.push(plan);
    return file;
  }
  await apply(seed);
  const imported = (await json('/api/projects')).filter(project => !before.includes(project.id));
  assert.equal(imported.length, 8);
  const held = new Map(await Promise.all(imported.map(async p => [p.id, await releaseSequences(json, p)])));
  const unlabelled = async () => { for (const project of imported) for (const issue of await json(`/api/projects/${project.id}/issues`)) {
    // Sentry's own numbers for "App 0" start with APP-0, so Spool's never do.
    assert.match(issue.short_id, /^APP-\d_2-1$/); assert.equal(issue.sentry_short_id, undefined); assert.equal(issue.sentry_count, undefined);
  } };
  await unlabelled();
  assert.equal([...held.values()].filter(order => order.has(shared)).length, 3);
  assert.equal([...held.values()].filter(order => order.has(retired)).length, 1);
  const files = [];
  for (const part of parts) files.push(await apply(part));
  const lastFile = files.at(-1);
  // The same upload planned again reuses its applied plan, the head's and one
  // the head has since moved past alike, with the gone keys it first listed.
  for (const at of [1, plans.length - 1]) {
    const again = await cli('dry-run', '--file', files[at - 1]);
    assert.equal(again.planId, plans[at].planId);
    assert.ok(plans[at].summary.gone > 0);
    assert.deepEqual(again.differences.gone, plans[at].differences.gone, 'a repeated plan answers its saved preview');
  }
  const door=sentryDoorClient({endpoint:origin,cookie,organization});
  const last=plans.at(-1), report=await door.reconcile(last.planId);
  assert.equal(report.ok,true,'the current head reconciles across its retained parts');
  const retainedEventIds=new Set([...rows(seed,'events'),...rows(next,'events')].map(event=>event.eventID));
  assert.equal(report.counts.byKind.event,retainedEventIds.size);
  assert.equal(report.counts.sourceRecords,report.sourceIds.length);
  assert.equal(new Set(report.sourceIds.map(({kind,sourceId})=>JSON.stringify([kind,sourceId]))).size,report.sourceIds.length);
  assert.equal(last.summary.gone,last.differences.gone.length,'the plan includes every omitted source key');

  const projectSlugs = new Map(rows(next, 'projects').map(p => [p.name, p.slug]));
  const addedTo = rows(next, 'releases').find(r => r.version === added).projects.map(p => p.slug);
  const expectedEvents = new Map(rows(next, 'events').map(e => [e.eventID, e]));
  const expectedIssues = new Map(rows(next, 'issues').map(i => [i.id, i]));
  const seen = new Set();
  let stacks = 0, php = 0, messages = 0, released = 0, shortened = 0, unchanged = 0;
  for (const project of imported) {
    const order = await releaseSequences(json, project), previous = held.get(project.id);
    for (const [name, seq] of previous) assert.equal(order.get(name), seq, 'an existing release keeps its project sequence, even after leaving the capture');
    const receivesNewRelease = addedTo.includes(projectSlugs.get(project.name));
    assert.equal(order.size, previous.size + Number(receivesNewRelease));
    if (receivesNewRelease) assert.ok(order.get(added) > Math.max(...previous.values()), 'a new release follows the project high water');

    for (const issue of await json(`/api/projects/${project.id}/issues`)) {
      // Sentry's short ID opens the issue it names.
      const packet = await json(`/api/projects/${project.id}/issues/${issue.sentry_short_id.toLowerCase()}/packet`), [latest] = packet.events;
      assert.equal(packet.issue.id, issue.id);
      assert.ok(latest?.historical, 'every imported issue has its latest event');
      assert.equal(issue.count, packet.events.length, 'the count is the events imported with the issue');
      const source = expectedEvents.get(latest.id);
      assert.ok(source && !seen.has(latest.id), 'each source event arrives on one issue');
      seen.add(latest.id);
      const expected = order.has(source.release.version) ? source.release.version : '';
      assert.equal(latest.event.release, expected);
      assert.equal(latest.release.sequence, order.get(expected) ?? 0, 'the event resolves its source release by name within the project');
      const sourceIssue = expectedIssues.get(source.groupID);
      assert.equal(sourceIssue.project.slug, projectSlugs.get(project.name));
      // The catch-up names every issue as Sentry does, those the first import made included, and shows Sentry's total.
      assert.equal(issue.sentry_short_id, sourceIssue.shortId);
      assert.match(issue.short_id, /^APP-\d_2-[0-9A-Z]+$/);
      assert.equal(issue.sentry_count, Number(sourceIssue.count));
      const issueRelease = sourceIssue.lastRelease?.version ?? expected;
      // A native archive restores only an issue whose watermark covers every event it holds.
      const watermark = Math.max(order.get(issueRelease) ?? 0, ...packet.events.map(event => event.release?.sequence ?? 0));
      if (watermark) {
        assert.equal(issue.latest_release_seq, watermark, 'the issue resolves its named release or the newest release of its events');
        if (issue.state === 'resolved') assert.equal(issue.resolved_seq, watermark);
      }
      if (latest.event.frames.length) {
        stacks++;
        // The copy shows the frames Sentry shows: a PHP stack located by file and
        // line, a JavaScript stack's source-mapped (not minified) top frame.
        const shown = source.entries[0].data.values.at(-1).stacktrace.frames.at(-1), [top] = latest.event.frames;
        if (source.platform === 'php') {
          php++;
          assert.equal(latest.event.sentry.platform, 'php', 'a PHP event keeps Sentry\'s platform');
          assert.equal(latest.event.frames.length, 30, 'every PHP frame with a file and line is located');
          assert.deepEqual(top, { file: shown.absPath, line: shown.lineNo, column: null, function: shown.function });
          assert.equal(latest.currentLookup[0].status, 'imported_raw_stack', 'Sentry kept the PHP stack as sent');
        } else {
          assert.deepEqual(top, { file: shown.absPath, line: shown.lineNo, column: shown.colNo - 1, function: shown.function });
          assert.equal(latest.currentLookup[0].status, 'imported_symbolicated_stack');
        }
      }
      else { messages++; assert.ok(latest.event.message, 'an event without a stack is shown as its message'); }
      if (expected) released++;
      if (issue.title.endsWith('…')) { shortened++; assert.equal(issue.title.length, 200); }
      else unchanged++;
    }
  }
  assert.deepEqual({ issues: seen.size, stacks, php, messages, released, shortened, unchanged },
    { issues: 160, stacks: 124, php: 16, messages: 36, released: 157, shortened: 18, unchanged: 142 });

  const repeat = await cli('dry-run', '--file', lastFile, '--catchup');
  assert.deepEqual(repeat.rejected, []);
  assert.equal(repeat.summary.created + repeat.summary.updated, 0, 'a repeated part changes nothing');
  assert.equal((await sentryDoorClient({ endpoint: origin, cookie, organization }).call('undo', { planId: repeat.planId })).state, 'cancelled');
  const [baseline, ...catchups] = plans;
  for (const plan of catchups.reverse()) assert.equal((await cli('undo', '--organization', organization, '--plan', plan.planId)).job.state, 'undone');
  for (const project of imported) {
    assert.deepEqual(await releaseSequences(json, project), held.get(project.id), 'undo restores the baseline release names and sequences');
    assert.equal((await json(`/api/projects/${project.id}/issues`)).length, 1);
  }
  await unlabelled();
  assert.equal((await cli('undo', '--organization', organization, '--plan', baseline.planId)).job.state, 'undone');
  assert.deepEqual((await json('/api/projects')).map(project => project.id), before, 'undo removes all imported projects and preserves pre-existing projects');
  console.log(`Sentry parts catch-up: ${parts.length} catch-up parts, 160 latest events and 124 stacks (16 PHP located, JavaScript source-mapped), undone.`);
}
