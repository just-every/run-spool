import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { largeOrganization } from '../../scripts/fixtures/sentry-organization.mjs';
import { exportCapture, splitBundle, MAX_PART_BYTES } from '../../scripts/sentry-export.mjs';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';

/** An organization export over the door's 2 MiB bound arrives in parts: the
 * first plans as the import, each later part as a catch-up over it. Every
 * issue then has its latest event (a stack where Sentry has one, the message
 * where it has none), a long title is shortened with its full text kept, a
 * repeated part changes nothing, and undo, newest first, removes it all. */
export async function partsCatchup({ origin, cookie, cli, json, scratch }) {
  const { bundle } = exportCapture(largeOrganization()), organization = bundle.organization.slug;
  const parts = splitBundle(bundle, { partBytes: 1024 * 1024 });
  assert.ok(parts.length > 2 && parts.every(part => Buffer.byteLength(JSON.stringify(part)) <= MAX_PART_BYTES), 'an export past 2 MiB is cut into bounded parts');
  const before = (await json('/api/projects')).map(project => project.id), plans = [];
  for (const [index, part] of parts.entries()) {
    const file = join(scratch, `large-part-${index + 1}.json`);
    await writeFile(file, JSON.stringify(part), { mode: 0o600 });
    const plan = await cli('dry-run', '--file', file, ...index ? ['--catchup'] : []);
    assert.deepEqual(plan.rejected, [], `part ${index + 1} plans with no refusal`);
    assert.equal((await cli('apply', '--organization', organization, '--plan', plan.planId, '--fingerprint', plan.fingerprint)).job.state, 'completed');
    plans.push(plan);
  }
  const imported = (await json('/api/projects')).filter(project => !before.includes(project.id));
  assert.equal(imported.length, 8);
  let issues = 0, stacks = 0, messages = 0, released = 0, shortened = 0;
  for (const project of imported) for (const issue of await json(`/api/projects/${project.id}/issues`)) {
    issues++;
    const packet = await json(`/api/projects/${project.id}/issues/${issue.id}/packet`), [latest] = packet.events;
    assert.ok(latest?.historical, 'every imported issue has its latest event');
    assert.equal(issue.count, packet.events.length, 'the count is the events imported with the issue');
    if (latest.event.frames.length) stacks++; else { messages++; assert.ok(latest.event.message, 'an event without a stack is shown as its message'); }
    if (latest.event.release) released++;
    if (packet.importedTitle) {
      shortened++;
      assert.ok(issue.title.length === 200 && issue.title.endsWith('…') && packet.importedTitle.startsWith(issue.title.slice(0, 60)), 'a long title is shortened, its full text kept');
    }
  }
  assert.deepEqual({ issues, stacks, messages, released, shortened }, { issues: 164, stacks: 147, messages: 17, released: 161, shortened: 18 });
  const repeat = await cli('dry-run', '--file', join(scratch, `large-part-${parts.length}.json`), '--catchup');
  assert.equal(repeat.summary.created + repeat.summary.updated, 0, 'a repeated part changes nothing');
  assert.equal((await sentryDoorClient({ endpoint: origin, cookie, organization }).call('undo', { planId: repeat.planId })).state, 'cancelled');
  for (const plan of plans.reverse()) assert.equal((await cli('undo', '--organization', organization, '--plan', plan.planId)).job.state, 'undone');
  assert.deepEqual((await json('/api/projects')).map(project => project.id), before, 'undo, newest part first, removes the whole import');
  console.log(`Sentry parts catch-up: ${parts.length} parts, 164 issues each with its latest event, undone.`);
}
