import { move, nativeProject, nativeIssue } from './stage.mjs';
import { capture, projectDetails, notes } from '../../../scripts/fixtures/sentry-working-company/capture.mjs';
import { backlog } from '../../../scripts/fixtures/sentry-working-company/backlog.mjs';
import { issueRow } from '../../../scripts/fixtures/sentry-working-company/errors.mjs';
import { releases, dists } from '../../../scripts/fixtures/sentry-working-company/releases.mjs';

const state = { unresolved: 'open', resolved: 'resolved', ignored: 'suppressed' };

/** What the old account held, set beside what is here now, issue by issue. */
export async function compare(at, now) {
  const native = new Map((await at.rows("SELECT i.id,i.title,i.state,i.first_seen,i.last_seen,p.manual priority,s.mode archived FROM issues i LEFT JOIN issue_priorities p ON p.issue=i.id LEFT JOIN issue_suppressions s ON s.issue=i.id AND s.state='active' WHERE i.algorithm='sentry-import-v1'")).map(row => [row.id, row]));
  const wrong = [], source = backlog(now).map(error => [error, issueRow(error, now)]);
  for (const [error, row] of source) {
    const here = native.get(nativeIssue(error.project, row.id));
    if (!here) { wrong.push(`${row.shortId}: missing`); continue; }
    if (here.state !== state[row.status]) wrong.push(`${row.shortId}: ${row.status} became ${here.state}`);
    if (Math.abs(here.last_seen - Date.parse(row.lastSeen)) > 1000) wrong.push(`${row.shortId}: last seen moved`);
    if (row.priority && here.priority === null) wrong.push(`${row.shortId}: priority ${row.priority} not kept`);
    if (row.substatus?.startsWith('archived_until') && !here.archived) wrong.push(`${row.shortId}: ${row.substatus} became forever`);
  }
  return { source: source.length, here: native.size, wrong };
}

export async function moveDay(at, now, { privacy, carryNotes }) {
  const moved = await move(at, capture(now)), compared = await compare(at, now);
  const reconciled = moved.checks.every(check => check.ok), rejected = moved.plans.reduce((sum, plan) => sum + plan.counts.rejected, 0);
  if (carryNotes) for (const { issue, note } of notes(now)) {
    const row = backlog(now).map(error => [error, issueRow(error, now)]).find(([, source]) => source.id === issue);
    await at.tool('spool.issues.comment', { project: nativeProject(row[0].project), issue: nativeIssue(row[0].project, issue), idempotency_key: `sentry-note-${note.id}`,
      body: `Copied from Sentry. ${note.user?.name ?? 'Unknown author'}, ${note.dateCreated}:\n${note.data.text}` }, 'spool:issues');
  }
  // From here to the end of the function: the owner's own decisions, once each.
  await at.connect();
  if (privacy) {
    const { scrubbingDraft } = await import('../../../scripts/sentry-privacy/convert.mjs'), { saveScrubbing } = await import('../../../scripts/sentry-privacy.mjs');
    at.ledger.owner.push('Save the prepared privacy rules');
    at.privacy = projectDetails().map(project => ({ source: project.slug, project: nativeProject(project.slug), ...scrubbingDraft(project) }));
    at.privacySaved = await saveScrubbing({ projects: at.privacy }, (path, method, body) => at.app.request(path, method, body));
  }
  at.ledger.owner.push('Approve the alert rules');
  at.rules = [];
  for (const plan of moved.plans) { const answer = await at.app.request(`/api/imports/business/${encodeURIComponent(plan.planId)}/alert-rules`, 'POST', { fingerprint: plan.fingerprint }); at.rules.push([answer.status, (await answer.text()).slice(0, 300)]); }
  return { ...moved, compared, reconciled, rejected };
}
/** Maps for every version still in customers' hands, uploaded before their errors arrive: the web app's and the mobile app's. */
export async function uploadMaps(at, sourceMap, debugIds, errors) {
  const statuses = [];
  for (const slug of ['bookings-web', 'bookings-mobile']) for (const age of ['old', 'current', 'today']) {
    // An event without a dist belongs to this build name.
    const path = `/api/projects/${nativeProject(slug)}`, release = releases[slug][age], build = dists[slug]?.[age] ?? '[sentry:no-dist]';
    await at.app.request(path + '/releases', 'POST', { name: release, build });
    statuses.push((await at.app.request(path + '/artifacts', 'POST', { release, build, debugId: debugIds[age], map: sourceMap(slug, age, errors) })).status);
  }
  return statuses;
}
