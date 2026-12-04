import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { largeOrganization } from '../../scripts/fixtures/sentry-organization.mjs';
import { exportCapture, splitBundle, MAX_PART_BYTES } from '../../scripts/sentry-export.mjs';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';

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
    assert.match(issue.short_id, /^SENTRY-[0-9A-F]{32}-1$/); assert.equal(issue.sentry_short_id, undefined); assert.equal(issue.sentry_count, undefined);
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
      assert.match(issue.short_id, /^SENTRY-[0-9A-F]{32}-[0-9A-Z]+$/);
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
