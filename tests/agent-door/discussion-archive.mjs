// Replay with the project's Node, pnpm and Chromium (or set RER_CHROMIUM_EXECUTABLE_PATH).
//   corepack pnpm@10.12.4 install --frozen-lockfile
//   corepack pnpm@10.12.4 run build:app
//   node tests/agent-door/discussion-archive.mjs
// For comparison, put just this test at the same path in 0.7.92 and rebuild.
// The first browser restore returns HTTP 400 with "Invalid discussion archive".
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { captureException } from '../../public/errors-capture.js';
import { admissionRuntime } from '../admission-runtime.mjs';
import { downloadBrowserArchive } from '../archive-download-ui.mjs';
import { archiveProjection } from '../archive.mjs';
import { signIn } from '../auth.mjs';
import { launchBrowser } from '../browser-launch.mjs';
import { nativeSponsor } from './people.mjs';
import { agentRuntime } from './runtime.mjs';

const project = 'dispatch', root = '/api/projects/' + project;
const note = 'Please check the afternoon route with @riley.';
const reply = 'The afternoon route has been checked.';

// Compare the actual discussion on both sides. Names, edit rights and the
// current viewer's subscription belong to the installation reading the thread.
function history({ issue, revision, comments, activity }) {
 return {
  issue, revision,
  comments: comments.map(({ author, canEdit, ...row }) => row),
  activity: activity.map(({ actor_name, ...row }) => row),
 };
}

async function download(page, origin, discussion) {
 await page.goto(origin + '/projects/' + project + '/settings#settings-data');
 const file = await downloadBrowserArchive(page, origin);
 const archive = await archiveProjection(new Response(await readFile(await file.path())));
 for (const table of ['credentials', 'sessions', 'oa_operators', 'oa_sessions', 'audit_actor_links', 'spool_agent_operations', 'agent_door_approvals'])
  assert.ok(!Object.hasOwn(archive.data, table), table + ' stays on the installation');
 for (const comment of archive.data.issue_comments) {
  assert.equal(comment.operator_id, '');
  const added = discussion.activity.find(a => a.kind === 'comment_added' && a.detail.comment === comment.id);
  assert.deepEqual([comment.actor_kind, comment.actor_label], [added.actor_kind, added.actor_label]);
 }
 assert.ok(archive.data.issue_subscriptions.every(row => row.state === 'inert'));
 return { ...archive, history: history(discussion) };
}

async function original(browser) {
 const app = await agentRuntime({}, undefined, { ownerEmail: 'dana@dispatch.example.test', proveOwner: false });
 try {
  await app.json('/api/organization', 'POST', { id: 'visits', name: 'Home Visits' });
  const { ingestKey } = await app.json('/api/projects', 'POST', { id: project, name: 'Dispatch' });
  const release = '1.4.0', build = 'desk';
  await app.json(root + '/releases', 'POST', { name: release, build });
  const error = new Error('Missing visit');
  error.stack = 'Error: Missing visit\n    at schedule (https://dispatch.example/visits.js:8:2)';
  const { issue, outcome } = await captureException(error, { endpoint: app.origin, project, ingestKey, release, build, environment: 'test' });
  assert.equal(outcome, 'accepted');
  const at = root + '/issues/' + issue;
  const member = await nativeSponsor(app, { project, name: 'Riley West', email: 'riley@dispatch.example.test' });
  await app.adopt();
  const mail = (await app.mail()).length;
  const asMember = { Cookie: member.cookie };
  await app.json(at + '/comments', 'POST', { body: 'Morning route checked.' }, asMember);
  await app.json(at + '/subscription', 'PUT', { version: 0, subscribed: false }, asMember);
  const add = async (body, sponsor) => {
   const result = await app.call('spool.issues.comment', { project, issue, body, idempotency_key: randomUUID() }, sponsor);
   assert.equal(result.isError, false, result._meta?.['com.runeditrun/error']?.code);
   return result.structuredContent;
  };
  const kept = await add(note);
  const edited = await add('Review the morning route.', member.claims);
  const removed = await add('Duplicate report.');
  await app.json(at + '/comments/' + edited.id, 'PATCH', { version: edited.version, body: 'Reviewed by dispatch@example.test.' }, asMember);
  await app.json(at + '/comments/' + removed.id, 'DELETE', { version: removed.version });
  const live = await app.json(at + '/discussion', 'GET', undefined, asMember);
  assert.deepEqual(live.comments.map(c => [c.actor, c.author, c.version]), [
   ['member', 'Riley West', 1], ['agent', "Dana Engineer's agent", 1], ['agent', "Riley West's agent", 2],
  ]);
  assert.equal(live.subscription.explicit, 'unsubscribed');
  assert.equal(live.comments[1].mentions.length, 1);
  assert.equal(live.comments[2].body, 'Reviewed by [email].');
  assert.equal((await app.mail()).length, mail);

  const page = await browser.newPage({ extraHTTPHeaders: { Cookie: app.cookie } });
  try {
   const archive = await download(page, app.origin, live);
   const { issue_comments: comments, issue_activity: activity, issue_subscriptions: subscriptions } = archive.data;
   assert.deepEqual(new Set(subscriptions.map(row => row.reason)), new Set(['comment', 'mention', 'manual']));
   assert.equal(comments.find(c => c.id === kept.id).actor_kind, 'agent');
   assert.ok(activity.some(a => a.kind === 'comment_edited' && a.actor_kind === 'member' && JSON.parse(a.detail).comment === edited.id));
   assert.ok(activity.some(a => a.kind === 'comment_deleted' && a.actor_kind === 'owner' && JSON.parse(a.detail).comment === removed.id));
   assert.ok(!comments.some(c => c.id === removed.id));
   return archive;
  } finally { await page.close(); }
 } finally { await app.stop(); }
}

async function restore(browser, archive, continueDiscussion) {
 const app = await admissionRuntime();
 try {
  const Cookie = await signIn(app.origin);
  const page = await browser.newPage({ extraHTTPHeaders: { Cookie } });
  try {
   const get = path => app.call(path, undefined, { Cookie });
   const read = async path => { const response = await get(path); assert.equal(response.status, 200, path); return response.json(); };
   assert.deepEqual(await read('/api/projects'), []);
   await page.goto(app.origin + '/setup');
   await page.getByRole('button', { name: 'Restore a private archive' }).click();
   await page.getByLabel('Archive to restore · max 16 MiB').setInputFiles({
    name: 'private-archive.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(archive.text),
   });
   const [result] = await Promise.all([
    page.waitForResponse(app.origin + '/api/restore'),
    page.getByRole('button', { name: 'Restore into empty installation' }).click(),
   ]);
   assert.equal(result.status(), 200, result.ok() ? undefined : (await result.json()).error);
   await page.waitForURL(url => url.pathname !== '/setup');
   assert.deepEqual(await read(root + '/keys'), []);
   const copy = await archiveProjection(await get('/api/archive'));
   for (const table of ['issue_comments', 'issue_activity', 'issue_subscriptions'])
    assert.deepEqual(copy.data[table], archive.data[table], table + ' round trip');

   const [issue] = await read(root + '/issues');
   const discussion = () => read(root + '/issues/' + issue.id + '/discussion');
   const before = await discussion();
   assert.deepEqual(history(before), archive.history);
   assert.deepEqual(before.subscription, { subscribed: false, explicit: null, reasons: [], version: 0 });
   for (const comment of before.comments) assert.equal(comment.author, comment.actor === 'agent' ? 'Agent' : 'Former member');
   const exported = await read(root + '/occurrence-export?since=0');
   assert.deepEqual(exported.issues[0].notes, before.comments.map(({ author, body, created }) => ({ author, body, created })));
   await page.goto(app.origin + '/projects/' + project + '/issues/' + issue.id);
   const timeline = page.locator('#issue-discussion .timeline');
   // Wait for the saved text in the timeline. The editor holds the draft before the PATCH completes.
   const entry = body => timeline.locator('li').filter({ has: page.locator('p.commit-message', { hasText: body }) });
   await expect(entry(note)).toContainText('Agent');
   await expect(timeline).toContainText('This comment was deleted or its author was erased.');
   if (!continueDiscussion) {
    await expect(entry(reply)).toContainText('Former member');
    return;
   }
   await page.getByLabel('Comment', { exact: true }).fill('Checking route.');
   await page.getByRole('button', { name: 'Post comment' }).click();
   await entry('Checking route.').getByRole('button', { name: 'Edit comment' }).click();
   await page.getByLabel('Edit comment', { exact: true }).fill(reply);
   await page.getByRole('button', { name: 'Save comment' }).click();
   await expect(entry(reply)).toContainText('Test owner');
   const after = await discussion();
   assert.deepEqual(after.comments.slice(0, -1), before.comments);
   const last = after.comments.at(-1);
   assert.deepEqual([last.actor, last.version, last.body], ['owner', 2, reply]);
   assert.deepEqual(after.subscription.reasons, ['comment']);
   assert.equal(after.revision, before.revision + 2);
   return await download(page, app.origin, after);
  } finally { await page.close(); }
 } finally { await app.close(); }
}

export async function discussionArchive() {
 const browser = await launchBrowser();
 try {
  const first = await original(browser);
  const second = await restore(browser, first, true);
  await restore(browser, second, false);
  console.log('Discussion archive passed with member and agent notes, edits, deletion, fresh owner reply and second restore.');
 } finally { await browser.close(); }
}

if (import.meta.main) await discussionArchive();
