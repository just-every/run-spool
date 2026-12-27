// Read-only display checks. Use the same native pair as operator-flow, with the
// alert and stamp boundaries exercised in review-inbox-flow and triage-journey.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { build } from 'esbuild';
import { createElement as el } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { launchBrowser } from './browser-launch.mjs';

await mkdir('.artifacts', { recursive: true });
const dir = await mkdtemp('.artifacts/triage-display-');
after(() => rm(dir, { recursive: true, force: true }));
const outfile = resolve(dir, 'views.mjs');
await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export * from './src/ui/workbench/IssueList';
    export * from './src/ui/workbench/IssueView';
    export * from './src/ui/workbench/ReviewViews';
    export * from './src/ui/workbench/EvidenceRail';
    export { previewLabel } from './src/ui/workbench/BulkTriage';
    export * from './src/ui/workbench/attention';
    export * from './src/ui/workbench/location';
    export { grouping } from './src/domain/privacy';
    export { issueProjection } from './src/domain/agent-projection';
    export { issueAttentionSql, decodeIssueAttention } from './src/domain/issue-attention';
    export { pendingReview, reviewQuery } from './src/domain/review/model';
    export { eventQuery } from './src/domain/investigation/query';
  ` },
  bundle: true, platform: 'node', packages: 'external', jsx: 'automatic', format: 'esm', loader: { '.css': 'empty' }, outfile,
});
const view = await import(pathToFileURL(outfile));
const project = 'cards', issue = 'card-title', path = view.hrefFor(project, 'issues', issue);
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory({ initialEntries: [path] }) });
const render = child => renderToStaticMarkup(el(RouterContextProvider, { router }, child));
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const corpus = JSON.parse(await readFile(new URL('./fixtures/grouping-labelled.json', import.meta.url)));
const [first, returned] = corpus.cases.find(c => c.id === 'default-correct-merge').events.map(row => row.event);
const late = { ...first, eventId: 'late-tab', message: 'Caption missing' };
const events = [first, returned, late].map((event, index) => ({
  id: event.eventId, event, received: Date.UTC(2026, 4, 1, 8 + index), currentLookup: [], occurrence: 'receipt-' + index,
}));
const base = { project, id: issue, title: 'TypeError: Caption missing', short_id: 'CARDS-7', state: 'open',
  priority: 'high', count: 3, client_dropped: 19, first_seen: events[0].received, last_seen: events[2].received, last_release: late.release };
const alert = (id, kind, index) => ({ id, kind, issue, created: events[index].received, payload: { release: { name: events[index].event.release } } });
const fresh = alert('first', 'new_issue', 0), regression = alert('return', 'regression', 1), spike = alert('peak', 'spike', 2);

// Supply immutable histories to the product's SELECT expressions. No seed writes,
// installation, review action, transport or recreation of the transition rules.
function readIssue(alerts, reviewed, state = 'open') {
  const db = new DatabaseSync(':memory:');
  try {
    const result = db.prepare(`WITH i(project,id,state) AS (VALUES(?,?,?)),
      alerts AS (SELECT i.project, i.id issue, value->>'id' id, value->>'kind' kind,
        value->>'created' created, value->'payload' payload FROM i, json_each(?)),
      review_stamps AS (SELECT project,id issue,? alert FROM i)
      SELECT ${view.issueAttentionSql}, ${view.pendingReview('i')} review_pending FROM i`
    ).get(project, issue, state, JSON.stringify(alerts), reviewed);
    return { ...base, state, ...view.decodeIssueAttention(result) };
  } finally { db.close(); }
}
const reopened = readIssue([spike, fresh, regression], fresh.id);
test('a delayed message and a spike do not replace the regression or carry an earlier review forward', () => {
  assert.equal(view.grouping(first).basis, view.grouping(returned).basis);
  assert.equal(view.grouping(late).basis, view.grouping(first).basis);
  assert.equal(readIssue([fresh], fresh.id).review_pending, 0);
  const resolved = readIssue([fresh], fresh.id, 'resolved');
  assert.equal(resolved.attention, null);
  assert.equal(resolved.review_pending, 0);
  assert.equal(readIssue([regression, fresh], fresh.id).review_pending, 1);
  assert.equal(reopened.review_pending, 1);
  assert.equal(reopened.attention.id, regression.id);
  assert.equal(view.attentionLabel(reopened.attention), 'Regressed in corpus-default-r2');
  assert.equal(readIssue([fresh, regression, spike], regression.id).review_pending, 0);
  assert.equal(view.occurrences(reopened), '3 · 19 more not sent');
  assert.deepEqual(view.destination(path), { project, view: 'issues', issue });
});

test('the packet summary agrees with the workbench and retains separate SDK counts', () => {
  for (const [row, label] of [[reopened, 'Reopened'], [readIssue([fresh], null), 'New'],
    [readIssue([fresh], null, 'acknowledged'), 'Open'], [readIssue([fresh], null, 'suppressed'), 'Ignored']]) {
    const packet = { project, issue: view.issueProjection(row), events: events.toReversed(), bounds: { availableEvents: 3, omittedEvents: 0 } };
    const summary = text(render(el(view.EvidenceRail, { packet, readOnly: true })));
    assert.ok(summary.includes(label + ' · 3 retained events'), 'Summary should say ' + label);
    assert.match(summary, /19 more not sent/);
    if (row === reopened) assert.match(summary, /Regressed in corpus-default-r2/);
    else assert.doesNotMatch(summary, /Regressed in/);
  }
});

test('an unanswered query never looks like an empty review queue', () => {
  const loading = text(render(el(view.IssueList, { project, rows: [], unseen: () => false, readOnly: true, revision: 0 })));
  assert.match(loading, /Loading issues/);
  assert.doesNotMatch(loading, /0 pending review|0 not viewed/);
});

test('a pasted title finds the earlier receipt while the short ID finds the whole issue', () => {
  const title = `${first.type}: ${first.message}`;
  const [settings, layout] = corpus.cases.find(c => c.id === 'distinct-entry-names').events.map(row => row.event);
  const receipts = [
    ...events.map(({ event }) => ({ issue, short: base.short_id, event })),
    { issue: 'settings', short: base.short_id + '0', event: { ...settings, message: 'Cannot read card width' } },
    { issue: 'layout', short: 'CARDS-8', event: { ...layout, type: 'Other' + first.type, message: first.message } },
  ];
  const db = new DatabaseSync(':memory:');
  try {
    const find = q => {
      const { sql, args } = view.eventQuery(q);
      return db.prepare(`WITH e AS (SELECT key position, ? project, value->>'issue' issue, value->>'short' short_id,
          value->'event' payload, value->>'$.event.release' release FROM json_each(?)),
        issue_short_ids AS (SELECT project, issue, issue assigned, short_id FROM e),
        audit(project,kind,detail,created,rowid) AS (SELECT NULL,NULL,NULL,NULL,NULL WHERE 0),
        sentry_import_targets(kind,id,source) AS (SELECT NULL,NULL,NULL WHERE 0)
        SELECT e.issue, e.payload->>'eventId' id FROM e WHERE ${sql} ORDER BY e.position`
      ).all(project, JSON.stringify(receipts), ...args).map(row => [row.issue, row.id]);
    };
    for (const q of [title, `"${title}"`, title.toLowerCase().replaceAll(' ', '   '), `release:${first.release} ${title}`]) {
      assert.deepEqual(find(q), [[issue, first.eventId]], q);
    }
    assert.deepEqual(find(`${title} release:${returned.release}`), []);
    assert.deepEqual(find(base.title), [[issue, late.eventId]]);
    assert.deepEqual(find(base.short_id.toLowerCase()), events.map(({ id }) => [issue, id]));
    for (const q of ['release:', 'unknown: value', 'error.type:']) assert.throws(() => view.eventQuery(q));
  } finally { db.close(); }
});

test('the group, the release that reopened it and the last incoming release are distinct', () => {
  const older = { ...readIssue([fresh], null, 'resolved'), count: 2, client_dropped: 0, resolution_mode: 'current', resolution_release: returned.release };
  const card = (row, entries) => render(el(view.IssueView, {
    project, packet: { project, issue: view.issueProjection(row), events: entries }, alert: view.issueAlert(row),
    readOnly: true, manageProject: false, manageOrganization: false, status: 'ready',
  }));
  const detail = text(card(reopened, events.toReversed()));
  assert.match(detail, /Reopened.*Regressed in corpus-default-r2/);
  assert.match(detail, /corpus-default-r1 · production/);
  assert.match(detail, /Loading events/);
  assert.doesNotMatch(detail, /0 matching events/);
  const fixed = text(card(older, [events[2], events[1]]));
  assert.match(fixed, /Resolved in corpus-default-r2/);
  assert.doesNotMatch(fixed, /Regressed in/);
  const empty = text(card({ ...older, count: 0, client_dropped: 0 }, []));
  assert.doesNotMatch(empty, /deleted by retention|Language javascript|No build supplied/);
  const unversioned = text(card({ ...older, resolution_release: null, resolved_seq: 0 }, []));
  assert.match(unversioned, /Resolved until the first event with a release/);
  const unknown = text(card({ ...older, resolution_mode: null, resolution_release: null }, []));
  assert.doesNotMatch(unknown, /Resolved in its current release|Reopens in a later release/);
  assert.match(unknown, /Reopening rule unavailable/);
  assert.match(text(card({ ...older, resolution_mode: 'plain' }, [])), /reopens on the next event/);
  assert.match(text(card({ ...older, resolution_mode: 'next' }, [])), /release after corpus-default-r2/);
  assert.match(text(card({ ...older, resolution_mode: 'named' }, [])), /Resolved for corpus-default-r2/);
});

test('row and page counts separate browser viewing, alert review and status', () => {
  const unrelated = corpus.cases.find(c => c.id === 'distinct-entry-names').events[1].event;
  assert.notEqual(view.grouping(first).basis, view.grouping(unrelated).basis);
  const other = { ...base, id: 'settings', title: unrelated.message, count: 1, client_dropped: 0,
    short_id: 'CARDS-8', attention: { ...fresh, issue: 'settings', id: 'settings-first' }, review_pending: 0 };
  const resolved = { ...other, id: 'previous', short_id: 'CARDS-9', state: 'resolved', attention: null, review_pending: 1 };
  const noAlert = { ...other, id: 'history', short_id: 'CARDS-10', state: 'suppressed', attention: null, review_pending: 0 };
  const unseen = a => !!a && a.id !== regression.id;
  const page = [reopened, other, resolved, noAlert];
  const table = render(el(view.IssueTable, { project, rows: page, unseen, readOnly: true }));
  const rows = [...table.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].slice(1).map(match => text(match[1]));
  assert.match(rows[0], /Caption missing.*Regressed in corpus-default-r2.*Viewed here · Pending review.*Reopened.*corpus-default-r1.*3 · 19 more not sent/);
  assert.match(rows[1], /Unseen here · Alert reviewed.*New/);
  assert.match(rows[2], /Pending review.*Resolved/);
  assert.doesNotMatch(rows[2] + rows[3], /Unseen here|Viewed here|Alert reviewed/);
  assert.equal((table.match(/unseen-issue/g) ?? []).length, 1);
  assert.ok(table.includes(`href="${path}"`));
  const firstPage = Array.from({ length: 25 }, (_, i) => ({
    ...other, id: 'item-' + i, short_id: 'CARDS-' + (i + 11), review_pending: 1,
    attention: { ...fresh, issue: 'item-' + i, id: 'new-' + i },
  }));
  const pending = firstPage.concat(page).filter(row => row.review_pending).length;
  const counts = rows => text(render(el(view.ReviewCounts, { rows, unseen, pending })));
  assert.match(counts(firstPage), /27 pending review across all matches · 25 unseen on this page/);
  assert.match(counts(page), /27 pending review across all matches · 1 unseen on this page/);
  const legacy = text(render(el(view.IssueTable, { project, rows: [view.issueProjection(other)], unseen, readOnly: true })));
  assert.match(legacy, /Unseen here/);
  assert.doesNotMatch(legacy, /Pending review|Alert reviewed/);
});

test('a mixed selection previews which alerts would actually change', () => {
  assert.equal(view.previewLabel('reviewed', { state: 'resolved', pending: true }), 'Mark alert reviewed · Status unchanged');
  assert.equal(view.previewLabel('reviewed', { state: 'open', pending: false }), 'No pending review · No change');
  assert.equal(view.previewLabel('reviewed', { state: 'open' }), 'Review status unavailable');
  assert.equal(view.previewLabel('acknowledged', { state: 'open' }), 'New or reopened → Open');
});

test('the selected occurrence has its own receipt time, even in a later packet', () => {
  const shown = text(render(el(view.OccurrenceFacts, { occurrence: events[1], dropped: 19 })));
  assert.match(shown, /Release corpus-default-r2 Build build-default-r2 Environment production Received May 1, 2026, 09:00 UTC/);
  assert.doesNotMatch(shown, /10:00/);
  const latest = text(render(el(view.OccurrenceFacts, { occurrence: events[2] })));
  assert.match(latest, /corpus-default-r1.*10:00 UTC/);
});

test('a saved query names its real scope and stops looking selected after narrowing', () => {
  const saved = view.reviewQuery({ q: 'review:pending environment:production', status: 'open', release: '', sort: 'latest' });
  assert.match(view.savedViewLabel(saved), /New or reopened · No release/);
  const current = { ...saved, assignee: 'all' };
  assert.equal(view.matchesView(saved, current), true);
  for (const edit of [{ q: saved.q + ' message:Caption' }, { status: 'all' }, { release: returned.release },
    { sort: 'priority' }, { assignee: 'me' }]) {
    assert.equal(view.matchesView(saved, { ...current, ...edit }), false);
  }
  assert.ok(!Object.hasOwn(saved, 'assignee'));
});

test('retry reads the same filters with unchanged rows, and reload restores the link after narrowing', async () => {
  const saved = view.reviewQuery({ q: 'environment:production', status: 'open', release: returned.release, sort: 'latest' });
  const script = await build({
    stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
      import { createRoot } from 'react-dom/client';
      import { useState } from 'react';
      import { DraftProvider } from './src/ui/workbench/shared';
      import { IssueList } from './src/ui/workbench/IssueList';
      const rows = [];
      function List() {
        const [revision, refresh] = useState(0);
        return <IssueList project="cards" rows={rows} readOnly revision={revision}
          unseen={() => false} onRefresh={() => refresh(n => n + 1)} />;
      }
      createRoot(document.querySelector('main')).render(<DraftProvider><List /></DraftProvider>);
    ` },
    bundle: true, write: false, jsx: 'automatic', loader: { '.css': 'empty' },
  });
  // Serve only a document. Go offline before mounting the real search controls.
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url.split('?')[0] !== view.hrefFor(project)) return res.writeHead(404).end();
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><main></main>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const retry = page.getByRole('button', { name: 'Retry search' });
    const search = page.getByLabel('Search issues');
    async function read(action) {
      const request = page.waitForRequest('**/issue-search?*');
      await action();
      const url = new URL((await request).url());
      await retry.waitFor();
      return Object.fromEntries(url.searchParams);
    }
    const mount = async () => {
      await page.context().setOffline(true);
      return read(() => page.addScriptTag({ content: script.outputFiles[0].text }));
    };
    await page.goto(`http://127.0.0.1:${server.address().port}${view.hrefFor(project)}?${new URLSearchParams(saved)}`);
    const initial = await mount();
    assert.deepEqual(initial, { ...saved, assignee: 'all', cursor: '' });
    assert.doesNotMatch(await page.locator('.issue-browser').textContent(), /0 pending review|0 not viewed/);
    await page.locator('.issue-filter-panel summary').click();
    assert.equal(await page.getByLabel('Release', { exact: true }).inputValue(), returned.release);
    assert.equal(await page.getByLabel('Environment', { exact: true }).inputValue(), 'production');
    assert.deepEqual(await read(() => retry.click()), initial);
    const copy = page.getByRole('button', { name: 'Copy search link' });
    await copy.click();
    await page.getByRole('button', { name: 'Search link copied' }).waitFor();
    const narrowed = await read(() => search.fill(saved.q + ' review:pending'));
    assert.deepEqual(narrowed, { ...initial, q: saved.q + ' review:pending' });
    assert.ok(await copy.isVisible(), 'The previous link did not include the new filter');
    await page.context().setOffline(false);
    await page.reload();
    assert.deepEqual(await mount(), initial);
    assert.equal(await search.inputValue(), saved.q);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
