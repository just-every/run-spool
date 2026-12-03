// A Sentry organization without team roles: team rows carry teamRole null and
// an organization key reads user.emails empty (Sentry lists them only to that
// user). Synthetic rows of the real API shape, through the owner door.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { admissionRuntime } from '../admission-runtime.mjs';
import { signIn } from '../auth.mjs';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';
import { rosterClient } from '../../scripts/sentry-roster.mjs';

const organization = 'tern-works';
const created = '2026-11-30T12:00:00Z';
const person = (id, orgRole, email = `person.${id}@tern.example`) => ({id, email, name: 'Person ' + id, orgRole, role: orgRole,
  pending: false, expired: false, dateCreated: created, flags: {'sso:linked': false, 'idp:provisioned': false},
  user: {id: 'u' + id, email, isActive: true, isSuspended: false, isManaged: false, emails: []}});
const people = [person('1', 'owner'), person('2', 'manager'), person('3', 'member'), person('4', 'billing'), person('5', 'member', '')];
const team = {id: '41', slug: 'tern', name: 'Tern', dateCreated: created, teamRole: 'admin'};
const projects = ['desk', 'portal'].map((slug, i) => ({id: String(i + 1), slug, name: slug, dateCreated: created, teams: slug === 'desk' ? [team] : []}));
const collection = (kind, response, scope = {}) => ({kind, project: null, ...scope, pages: [{cursor: null, nextCursor: null, response}]});
const bundle = {format: 'spool-sentry-org-export', version: 1, organization: {id: '11', slug: organization, region: 'us'},
  window: {start: created, end: created}, omissions: [], collections: [collection('projects', projects), collection('releases', []),
    collection('teams', [team]), collection('members', people),
    collection('team-members', people.map(row => ({...row, teamRole: null, teamSlug: team.slug})), {team: team.slug})]};

let app, owner, plan;
before(async () => {
  app = await admissionRuntime({}, {hostedMail: true});
  owner = await signIn(app.origin, {emailLink: true});
  const client = sentryDoorClient({endpoint: app.origin, cookie: owner, organization});
  plan = await client.plan(Buffer.from(JSON.stringify(bundle)));
  await client.apply(plan.planId, plan.fingerprint);
});
after(async () => { await app?.close(); });

test('null team roles read as the org role implies; an unproven address refuses the person', async () => {
  // Billing has no team role in Sentry: it keeps the existing refusal. A member
  // with no address is refused with the endpoint and scope that would prove one.
  assert.deepEqual(plan.rejected.map(row => row.reasonCode).sort(), ['member_address_required', 'record_not_importable']);
  assert.match(plan.reasonLabels.member_address_required, /organizations\/\{organization\}\/members\/.*member:read/);
  const review = await rosterClient(app.origin, owner).review(organization);
  const bySource = Object.fromEntries(review.members.map(row => [row.sourceId, row]));
  assert.deepEqual(Object.keys(bySource).sort(), ['1', '2', '3']);
  const desk = bySource['3'].projects[0]?.project;
  // Member -> contributor: member scope on its team's project only.
  assert.deepEqual(bySource['3'].projects, [{project: desk, role: 'member'}]);
  // Manager -> team admin: maintainer, as the manager role already gets, on its team's project only.
  assert.deepEqual(bySource['2'].projects, [{project: desk, role: 'maintainer'}]);
  // Owner -> team admin: still the owner route's separate approval, with no scope.
  assert.deepEqual([bySource['1'].decision, bySource['1'].projects], ['hold', []]);
  for (const id of ['2', '3']) assert.equal(bySource[id].decision, 'admit', 'Sentry\'s own member address admits ' + id);

  const result = await rosterClient(app.origin, owner).apply(review);
  assert.deepEqual(result.counts, {admitted: 2, held: 1});
});
