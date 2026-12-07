import assert from 'node:assert/strict';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';
import { CATALOGUE } from '../../src/modules/agent-door/conformance/crypto.mjs';

const date = '2026-02-02T12:00:00Z';
export const eventId = '1aaabbbbccccddddeeeeffff00001111';
export const issueTitle = 'Synthetic checkout: historical error';
export const ruleName = 'Synthetic source issue rule';
export const activeEmail = 'active-reader@example.test';
export const heldEmail = 'held-reader@example.test';

const project = 'checkout';
const team = { id: '41', slug: 'checkout-team', name: 'Checkout team', dateCreated: date };
const release = 'checkout@history';
const collection = (kind, response, scope = {}) => ({
  kind, project: null, ...scope, pages: [{ cursor: null, nextCursor: null, response }],
});

function person(id, email, suspended) {
  return {
    id, email, name: `Synthetic reader ${id}`, orgRole: 'member', pending: false, expired: false, dateCreated: date,
    user: { id: `user-${id}`, email, isActive: true, isSuspended: suspended, isManaged: false, emails: [] },
  };
}

export function detailedBundle(organization, { history = false, people = false, rules = false, projectName = `Synthetic ${organization}` } = {}) {
  const projects = [{ id: '101', slug: project, name: projectName, dateCreated: date, teams: [team] }];
  const collections = [collection('projects', projects), collection('teams', [team]), collection('releases', history ? [
    { version: release, dateCreated: date, projects: [{ slug: project }] },
  ] : [])];
  if (history) collections.push(
    collection('issues', [{ id: '501', shortId: 'CHECKOUT-2', title: issueTitle, status: 'unresolved', firstSeen: date, lastSeen: date }], { project }),
    collection('events', [{ eventID: eventId, groupID: '501', dateCreated: date, release: { version: release },
      environment: 'test', entries: [{ type: 'exception', data: { values: [{ type: 'TypeError', value: issueTitle,
        stacktrace: { frames: [{ filename: 'src/checkout.js', lineNo: 21, colNo: 1, function: 'checkout' }] },
      }] } }],
    }], { project }),
  );
  if (people) {
    const members = [person('1', activeEmail, false), person('2', heldEmail, true)];
    collections.push(collection('members', members), collection('team-members', members.map(member => ({
      ...member, teamRole: 'contributor', teamSlug: team.slug,
    })), { team: team.slug }));
  }
  if (rules) collections.push(collection('rules', [{ id: 'rule-1', name: ruleName, dateCreated: date,
    conditions: [{ id: 'sentry.rules.conditions.first_seen_event.FirstSeenEventCondition' }], filters: [],
    actions: [{ id: 'sentry.integrations.slack.notify_action.SlackNotifyServiceAction' }], actionMatch: 'all', filterMatch: 'all', frequency: 5,
  }], { project }));
  return Buffer.from(JSON.stringify({
    format: 'spool-sentry-org-export', version: 1, organization: { id: '1', slug: organization, region: 'us' },
    window: { start: date, end: date }, collections, omissions: [],
  }));
}

export function csvHistory(occurrences = 1) {
  const rows = Array.from({ length: occurrences }, (_, index) => {
    const id = index ? index.toString(16).padStart(32, '0') : eventId;
    return `${id},CSV-HISTORY-2,csv-history,${date},${issueTitle},test\r\n`;
  });
  return Buffer.from('id,issue,project,timestamp,title,environment\r\n' + rows.join(''));
}

// These independently signed fixture rules give the same answers for Spool's
// relevant classes as the held company policies. The grants below are synthetic.
export function policy({ access = false, destructive = false, sensitive = true } = {}) {
  return { schema: 'rer-agent-policy/1', catalogue: CATALOGUE, rules: [
    { id: 'default-deny', class: '*', do: 'blocked' },
    { id: 'internal', class: 'standard', do: 'autonomous' },
    { id: 'sensitive', class: 'sensitive', do: sensitive ? 'autonomous' : 'blocked' },
    { id: 'deny-widening', class: 'access', do: 'blocked' },
    { id: 'deny-destruction', class: 'destructive', do: 'blocked' },
    ...access ? [{ id: 'fixture-widening', seed: 'errors-workbench', class: 'access', direction: 'widens', do: 'autonomous' }] : [],
    ...destructive ? [{ id: 'fixture-destruction', seed: 'errors-workbench', class: 'destructive', do: 'autonomous' }] : [],
  ], spend: { none: true } };
}

export function pairedDoor(app, organization, format = 'json') {
  const transport = async (action, body, namespace, headers, scope = 'spool:import') => app.request('/api/rer/import/' + action, 'POST', body, {
    ...headers, Cookie: '', Authorization: 'Bearer ' + await app.token({ scope }), 'X-Import-Source': namespace,
  });
  const door = sentryDoorClient({ organization, format, transport });
  return { ...door, post: (action, body, { namespace = `${format === 'csv' ? 'sentry-csv' : 'sentry-org'}:${organization}`, scope } = {}) =>
    transport(action, body, namespace, { 'X-Import-Report-Pages': '1' }, scope) };
}

export async function refused(response, status, code) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  if (code) assert.equal(body.error, code);
}

export function applyInput(plan) {
  return { planId: plan.planId, reviewedFingerprint: plan.fingerprint };
}
