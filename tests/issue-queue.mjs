import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { freePort } from './admission-runtime.mjs';
import { signIn } from './auth.mjs';
import { launchBrowser } from './browser-launch.mjs';
import { api } from './runtimes/harness.mjs';
import { startTestWorker } from './worker.mjs';

// Keep the capture identities as the independent inventory for both shifts.
async function capture(json, id, size, low = false) {
  const project = await json('/api/projects', 'POST', { id, name: id });
  const base = '/api/projects/' + id, ids = [];
  if (size) await json(base + '/releases', 'POST', { name: 'autumn', build: 'web' });
  for (let i = 0; i < size; i++) {
    const { issue } = await json('/api/ingest/' + id, 'POST', {
      version: 1, eventId: id + '-test-' + i, release: 'autumn', build: 'web',
      environment: i < 26 ? 'production' : 'staging', type: 'SortingError', message: 'Synthetic parcel ' + i,
      frames: [{ file: 'https://parcel.example/app.js', function: 'sortParcel' + i, line: i + 1, column: 0 }],
    }, { Cookie: '', Authorization: 'Bearer ' + project.ingestKey });
    assert.ok(issue);
    ids.push(issue);
    if (low) {
      const path = base + '/issues/' + issue + '/priority';
      await json(path, 'PUT', { priority: 'low', version: (await json(path)).version });
    }
  }
  assert.equal(new Set(ids).size, size);
  return ids;
}

const worker = await startTestWorker(await freePort(), { MAIL_PROVIDER: 'none' });
const { origin } = worker;
let browser;
try {
  const cookie = await signIn(origin), { json } = api(origin, cookie);
  const all = await capture(json, 'copper', 102), low = await capture(json, 'pewter', 3, true);
  await capture(json, 'tin', 0);
  const base = '/api/projects/copper', bounded = await json(base + '/issues');
  assert.equal(bounded.length, 100);
  assert.ok(bounded.every(row => !all.slice(0, 2).includes(row.id)));

  browser = await launchBrowser();
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addCookies(cookie.split('; ').map(pair => ({
    name: pair.split('=')[0], value: pair.slice(pair.indexOf('=') + 1), url: origin,
  })));
  const first = await context.newPage(), query = 'priority:high environment:production';
  const filters = page => page.locator('.issue-filter-panel>summary').click();
  const next = page => page.getByRole('button', { name: 'Next', exact: true }).click();
  const counts = page => page.locator('.issue-count-line');
  await first.goto(origin + '/projects/copper/issues');
  await expect(counts(first)).toContainText('102 issues in this project (25 on this page)');
  await filters(first);
  await first.getByLabel('Search issues').fill(query);
  await first.getByLabel('Status', { exact: true }).selectOption('open');
  await first.getByLabel('Release', { exact: true }).selectOption('autumn');
  await expect(counts(first)).toContainText('26 issues matching your filters (25 on this page)');
  await next(first);
  await expect(counts(first)).toContainText('(1 on this page)');
  await first.getByRole('button', { name: 'Copy search link' }).click();
  await first.getByText('Search link copied', { exact: true }).waitFor();
  const link = await first.evaluate(() => navigator.clipboard.readText());

  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 900 });
  const search = page.getByLabel('Search issues'), rows = page.locator('.issue-open');
  const ids = () => rows.evaluateAll(links => links.map(a => a.pathname.split('/').at(-1)));
  const project = id => page.locator('.project-picker select').selectOption(id);
  // Back restores Copper's linked address, but its cleared draft still wins.
  // This quoted search would match just one Pewter row if the link leaked.
  const handoff = new URL(link);
  handoff.searchParams.set('q', '"Synthetic parcel 0"');
  handoff.searchParams.set('sort', 'latest');
  await page.goto(handoff.href);
  await expect(search).toHaveValue(handoff.searchParams.get('q'));
  await expect(rows).toHaveCount(1);
  assert.deepEqual(await ids(), [all[0]]);
  await filters(page);
  await page.getByLabel('Status', { exact: true }).selectOption('resolved');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(counts(page)).toContainText('102 issues in this project');
  await rows.first().click();
  await page.getByRole('link', { name: 'All issues', exact: true }).waitFor();
  async function backThenPickPewter(q, expected) {
    await page.goBack();
    await expect(page).toHaveURL(handoff.href);
    await expect(counts(page)).toContainText('102 issues in this project');
    await expect(page.getByLabel('Sort', { exact: true })).toHaveValue('latest');
    const request = page.waitForRequest('**/pewter/issue-search?*');
    await project('pewter');
    await expect(page).toHaveURL(origin + '/projects/pewter/issues');
    assert.deepEqual(Object.fromEntries(new URL((await request).url()).searchParams),
      { q, status: 'all', release: 'all', sort: 'priority', assignee: 'all', cursor: '' });
    await expect(rows).toHaveCount(expected.length);
    assert.deepEqual(new Set(await ids()), new Set(expected));
  }
  await backThenPickPewter('', low);
  await search.fill('function:sortParcel1');
  await expect(rows).toHaveCount(1);
  await backThenPickPewter('function:sortParcel1', [low[1]]);

  await page.goto(link);
  await expect(rows).toHaveCount(25);
  await expect(page.locator('.pagination')).toContainText('Page 1 · 26 matching issues');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const seen = await ids();
  await next(page);
  await expect(rows).toHaveCount(1);
  assert.deepEqual(new Set([...seen, ...await ids()]), new Set(all.slice(0, 26)));
  await rows.click();
  await page.getByRole('link', { name: 'All issues', exact: true }).click();
  await expect(search).toHaveValue(query);
  await expect(counts(page)).toContainText('26 issues matching your filters');
  await project('pewter');
  await expect(counts(page)).toContainText('3 issues in this project');
  await expect(page.locator('.priority-chip')).toHaveText(['Low', 'Low', 'Low']);
  await search.fill('priority:high');
  await expect(counts(page)).toContainText('0 issues matching your filters');
  await project('tin');
  await page.getByRole('heading', { name: 'Waiting for the first error' }).waitFor();
  await project('pewter');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows).toHaveCount(3);
  assert.deepEqual(new Set(await ids()), new Set(low));
  await project('copper');
  await expect(search).toHaveValue(query);
  await filters(page);
  const status = page.getByLabel('Status', { exact: true }), release = page.getByLabel('Release', { exact: true });
  await expect(status).toHaveValue('open');
  await expect(release).toHaveValue('autumn');
  await expect(counts(page)).toContainText('26 issues matching your filters (25 on this page)');

  await context.setOffline(true);
  await next(page);
  await expect(counts(page)).toHaveText('Issue counts unavailable');
  await expect(page.locator('.issue-filter-empty')).toHaveCount(0);
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Retry search' }).click();
  await expect(rows).toHaveCount(1);
  assert.deepEqual(await ids(), [all[0]]);
  await page.locator('tbody input[type=checkbox]').check();
  await page.getByRole('button', { name: 'Preview triage' }).click();
  await page.getByRole('button', { name: 'Apply to 1 issue', exact: true }).click();
  await expect(rows).toHaveCount(25);
  assert.deepEqual(new Set(await ids()), new Set(all.slice(1, 26)));
  await expect(counts(page)).toContainText('25 issues matching your filters');

  // The next shift resolves a second issue outside the bounded list.
  const path = base + '/issues/' + all[1], { issue } = await json(path + '/packet');
  await json(path, 'PATCH', { state: 'resolved', revision: issue.revision, resolution: 'plain' });
  assert.deepEqual(await json(base + '/issues'), bounded);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(counts(page)).toContainText('24 issues matching your filters');
  assert.deepEqual(new Set(await ids()), new Set(all.slice(2, 26)));
  await search.fill('');
  await release.selectOption('all');
  await status.selectOption('all');
  await expect(counts(page)).toContainText('102 issues in this project (25 on this page) · 100 New or reopened · 1 Open · 1 Resolved');
  await next(page);
  await expect(page.locator('.pagination')).toContainText('Page 2');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export JSON' }).click();
  const file = await download, chunks = [];
  assert.equal(await file.failure(), null);
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString());
  assert.equal(exported.bounds.complete, true);
  assert.equal(exported.total, all.length);
  assert.equal(exported.rows.length, all.length);
  assert.deepEqual(new Set(exported.rows.map(row => row.id)), new Set(all));
  assert.equal(exported.rows.find(row => row.id === all[0]).state, 'acknowledged');
  assert.equal(exported.rows.find(row => row.id === all[1]).state, 'resolved');
  assert.deepEqual(new Set(exported.rows.filter(row => row.state === 'open').map(row => row.id)), new Set(all.slice(2)));
  console.log('Issue handoff reconciled 102, 3 and 0 groups, copied search, offline retry, two state changes and full export.');
} finally {
  await browser?.close();
  await worker.stop();
}
