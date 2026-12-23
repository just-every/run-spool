import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { rollbarDoorClient } from '../../scripts/rollbar-import.mjs';
import { agentRuntime } from '../agent-door/runtime.mjs';
import { rollbarFixture } from '../rollbar-import/fixture.mjs';
import {
  activeEmail, applyInput, csvHistory, detailedBundle, eventId, heldEmail, issueTitle, pairedDoor, policy, refused, ruleName,
} from './policy-effects-fixture.mjs';

const business = '/api/imports/business';
const issues = project => `/api/projects/${project}/issues`;
const rules = project => `/api/projects/${project}/alerting/rules`;
const sensitiveImport = { kind: 'Sentry import records', counterparty: 'internal' };

async function auditDecision(app, action, expected) {
  const page = await app.json('/agents/api/audit?agent=' + app.context.agentId);
  assert.equal(page.differs_from_policy, 0, 'Recorded decisions match the adopted rules');
  const row = page.rows.findLast(row => row.tool === 'spool.import.' + action && row.outcome === 'done');
  assert.ok(row, `Missing successful ${action} audit decision`);
  assert.equal(row.revision, app.context.revision);
  const classes = Object.fromEntries(row.classes.map(item => [item.class, item.facts]));
  assert.deepEqual(Object.keys(classes).sort(), Object.keys(expected).sort());
  for (const [cls, facts] of Object.entries(expected)) {
    assert.ok(classes[cls].measure > 0, `${cls} must account for the operation`);
    for (const [key, value] of Object.entries(facts)) assert.equal(classes[cls][key], value);
  }
  console.log('POLICY-FACTS ' + JSON.stringify({ action, classes: row.classes }));
}

async function importedProject(app, plan) {
  const status = await app.json('/api/operator/import/status', 'POST', { planId: plan.planId }, {
    'X-Import-Source': plan.namespace, 'X-Import-Report-Pages': '1',
  });
  assert.equal(status.projectIds.length, 1);
  return status.projectIds[0];
}

async function importedHistory(app, door, plan, completed) {
  const status = await door.status(plan.planId);
  assert.equal(status.fingerprint, plan.fingerprint);
  assert.equal(status.job.id, completed.job.id);
  assert.equal(status.job.state, 'completed');
  const report = await door.reconcile(plan.planId);
  assert.equal(report.ok, true);
  assert.equal(report.counts.byKind.event, 1);
  const project = await importedProject(app, plan);
  const [issue] = await app.json(issues(project));
  assert.equal(issue.title, issueTitle);
  assert.equal(issue.count, 1);
  const packet = await app.json(`${issues(project)}/${issue.id}/packet`);
  assert.deepEqual(packet.events.map(({ event, historical }) => [event.eventId, historical]), [[eventId, true]]);
  assert.deepEqual(await app.json(`/api/projects/${project}/alerts`), []);
  return { project, issue };
}

async function assertNativeDirectory(app, project, original) {
  const [directory, { proposals }] = await Promise.all([
    app.json('/api/organization'), app.json('/api/organization/imports'),
  ]);
  assert.deepEqual(directory.invites, original.invites);
  assert.deepEqual(directory.grants, original.grants, 'No credentials or project grants issued by the move');
  const eligible = directory.members.find(member => member.email === activeEmail);
  assert.deepEqual([eligible.state, eligible.operatorStatus, eligible.operator_id], ['active', 'admitted', null]);
  assert.ok(!directory.members.some(member => member.email === heldEmail));
  const active = proposals.find(row => row.kind === 'member' && row.payload.email === activeEmail);
  const held = proposals.find(row => row.kind === 'member' && row.payload.email === heldEmail);
  assert.equal(active.admitted, true);
  assert.deepEqual(active.payload.grants, [{ project, role: 'member' }]);
  assert.equal(held.admitted, false);
  assert.deepEqual(held.payload.directory, { state: 'held', reason: 'suspended' });
  const alert = proposals.find(row => row.kind === 'alert' && row.project === project);
  assert.deepEqual([alert.state, alert.payload.name, alert.payload.enabled], ['pending', ruleName, false]);
  assert.deepEqual(await app.json(rules(project)), []);
}

async function approveRules(app, plan, project) {
  const route = `${business}/${plan.planId}/alert-rules`;
  await refused(await app.request(route, 'POST', { fingerprint: plan.fingerprint }, {
    Cookie: '', Authorization: 'Bearer ' + await app.token({ scope: 'spool:import' }),
  }), 401);
  await refused(await app.request(route, 'POST', { fingerprint: '0'.repeat(64) }), 409);
  assert.deepEqual(await app.json(rules(project)), []);
  assert.deepEqual(await app.json(route, 'POST', { fingerprint: plan.fingerprint }), { created: 1 });
  const [rule] = await app.json(rules(project));
  assert.deepEqual([rule.name, Boolean(rule.enabled)], [ruleName, false], 'The unavailable Slack destination stays inert');
}

async function protectsAttachedFeedback(app, door, plan, project) {
  const key=await app.json(`/api/projects/${project}/keys`, 'POST', {kind:'ingest',name:'Local feedback fixture'});
  const dsn=new URL(key.dsn);
  const id='ef'.repeat(16);
  const report={event_id:id,type:'feedback',contexts:{feedback:{message:'Synthetic attached report',associated_event_id:eventId}}};
  const response=await fetch(app.origin+'/api'+dsn.pathname+'/envelope/?sentry_key='+dsn.username+'&sentry_version=7',{
    method:'POST',body:'{}\n{"type":"feedback"}\n'+JSON.stringify(report),
  });
  assert.ok(response.ok, 'Local SDK feedback was accepted');
  await response.body?.cancel();
  const list=()=>app.json(`/api/projects/${project}/feedback`);
  const before=await list();
  assert.ok(before.items.some(row=>row.id===id && row.association==='attached'));
  await refused(await door.post('undo',{planId:plan.planId}),409,'native_edit_conflict');
  assert.deepEqual(await list(),before);
  assert.equal((await door.status(plan.planId)).job.state,'completed');
  assert.equal((await app.json(`/api/projects/${project}/feedback/${id}`,'DELETE')).withdrawn,true);
}

async function refusesNewDependencyDuringUndo(app) {
  const door = pairedDoor(app, 'policy-partial-undo', 'csv');
  const plan = await door.plan(csvHistory(26));
  assert.equal(plan.counts.rejected, 0);
  const completed = await door.apply(plan.planId, plan.fingerprint);
  const project = await importedProject(app, plan);
  const input = { planId: plan.planId };
  const first = await door.call('undo', input);
  assert.equal(first.job.state, 'undoing', 'The import has enough native effects to span Undo requests');
  assert.equal(first.job.id, completed.job.id);
  assert.ok(first.job.fence > completed.job.fence);

  const keys = `/api/projects/${project}/keys`;
  const added = await app.request(keys, 'POST', { kind: 'ingest', name: 'Independent synthetic key' });
  assert.equal(added.status, 201);
  await added.body?.cancel();
  await refused(await door.post('undo', input), 409, 'native_edit_conflict');
  const stopped = (await door.status(plan.planId)).job;
  assert.deepEqual([stopped.id, stopped.state, stopped.fence], [first.job.id, first.job.state, first.job.fence]);
  assert.ok((await app.json(keys)).some(key => key.name === 'Independent synthetic key'));
}

async function refusesVisibilityDrift(app, door, organization, project) {
  const projectName = 'Renamed by source metadata';
  const plan = await door.plan(detailedBundle(organization, { projectName }), { catchup: true });
  assert.equal(plan.counts.rejected, 0);
  assert.ok(plan.summary.updated > 0, 'The reviewed catch-up writes project metadata');
  const currentTeam = async () => (await app.json('/api/organization')).teams.find(row => row.project === project).team;
  const changeTeam = team => app.json(`/api/organization/projects/${project}`, 'PUT', { team });
  const originalTeam = await currentTeam();
  const newTeam = 'Native reassignment after review';
  // Inject a destination change AFTER policy admission, in the same D1
  // transaction that attempts to reserve the reviewed approval.
  await app.DB.prepare(`CREATE TRIGGER fixture_concurrent_team AFTER INSERT ON ik_door_approvals
   BEGIN UPDATE spool_project_teams SET team='Concurrent team' WHERE team='Checkout team'; END`).run();
  try {
    await refused(await door.post('apply', applyInput(plan)), 409);
    assert.equal((await door.status(plan.planId)).job, null);
    assert.equal(await currentTeam(), originalTeam);
    assert.equal(await app.DB.prepare('SELECT 1 FROM ik_door_approvals WHERE plan_id=?').bind(plan.planId).first(), null);
  } finally {
    await app.DB.prepare('DROP TRIGGER fixture_concurrent_team').run();
  }
  await changeTeam(newTeam);
  await refused(await door.post('apply', applyInput(plan)), 409, 'import_destination_changed');
  assert.equal((await door.status(plan.planId)).job, null);
  assert.equal(await currentTeam(), newTeam);
  assert.notEqual((await app.json('/api/projects')).find(row => row.id === project).name, projectName);
  await changeTeam(originalTeam);
}

/** The paired agent moves a Rollbar project under the same policy, without the owner's cookie. */
async function rollbarByAgent(app) {
  const door = rollbarDoorClient({ transport: async (action, body, namespace) => app.request('/api/rer/import/' + action, 'POST', body, {
    Cookie: '', Authorization: 'Bearer ' + await app.token({ scope: 'spool:import' }), 'X-Import-Source': namespace,
  }) });
  const bundle = rollbarFixture(), { pages } = bundle.collections.find(row => row.kind === 'occurrences');
  while (pages.length < 130) pages.push({ page: pages.length + 1, response: { err: 0, result: { ...pages[1].response.result, id: 3000 + pages.length } } });
  const plan = await door.plan(Buffer.from(JSON.stringify(bundle)));
  assert.equal(plan.counts.rejected, 0);
  await app.adopt(policy({ sensitive: false }));
  await assert.rejects(door.apply(plan.planId, plan.fingerprint), error => error.code === 'policy_blocked');
  await app.adopt(policy());
  await door.apply(plan.planId, plan.fingerprint);
  await auditDecision(app, 'apply', { standard: {}, sensitive: { kind: 'Rollbar import records', counterparty: 'internal' } });
  assert.equal((await door.reconcile(plan.planId)).ok, true);
  assert.equal((await app.json(issues('rollbar-71'))).find(row => row.title === 'Checkout failure 1').state, 'resolved');
  await assert.rejects(door.undo(plan.planId), error => error.code === 'policy_blocked');
}

export async function policyEffects() {
  const app = await agentRuntime({ MAIL_RELAY_URL: 'https://fixture-mail.invalid/send', MAIL_RECIPIENTS: 'any' }, undefined, {
    mailProvider: 'rer',
  });
  try {
    await app.json('/api/organization', 'POST', { id: 'policy-effects', name: 'Synthetic policy workspace' });
    const unrelatedProject = 'native-project';
    await app.json('/api/projects', 'POST', { id: unrelatedProject, name: 'Unrelated native project' });
    const nativeDirectory = await app.json('/api/organization');
    const projects = () => app.json('/api/projects');
    const originalProjects = await projects();
    await app.adopt(policy());
    assert.equal((await app.json(business)).enabled, true);

    const csv = pairedDoor(app, 'policy-csv', 'csv');
    const csvPlan = await csv.plan(csvHistory());
    assert.equal(csvPlan.counts.rejected, 0);
    assert.equal((await csv.status(csvPlan.planId)).job, null);
    assert.deepEqual(await projects(), originalProjects, 'Preview leaves the native projects untouched');

    const organization = 'policy-detailed';
    const detailed = pairedDoor(app, organization);
    const visibility = await detailed.plan(detailedBundle(organization));
    assert.deepEqual(visibility.roster, { active: 0, held: 0, existing: 0 });
    await refused(await detailed.post('apply', applyInput(visibility)), 403, 'policy_blocked');
    assert.deepEqual(await projects(), originalProjects, 'People-free team assignment is gated by the access rule');

    await app.adopt(policy({ access: true }));
    const visible = await detailed.apply(visibility.planId, visibility.fingerprint);
    await auditDecision(app, 'apply', { standard: {}, sensitive: sensitiveImport, access: { direction: 'widens' } });
    assert.equal((await detailed.reconcile(visibility.planId)).ok, true);
    const detailedProject = await importedProject(app, visibility);
    const directory = await app.json('/api/organization');
    assert.ok(directory.teams.some(row => row.project === detailedProject && row.organization === directory.organization.id));
    assert.deepEqual(directory.members, nativeDirectory.members);
    assert.deepEqual(await app.json(`/api/projects/${detailedProject}/keys`), []);

    await app.adopt(policy());
    const historical = await detailed.plan(detailedBundle(organization, { history: true }), { catchup: true });
    assert.equal(historical.counts.rejected, 0);
    assert.deepEqual(await app.json(issues(detailedProject)), []);
    await app.adopt(policy({ sensitive: false }));
    await refused(await csv.post('apply', applyInput(csvPlan)), 403, 'policy_blocked');
    assert.equal((await csv.status(csvPlan.planId)).job, null);
    await app.adopt(policy());
    const csvCompleted = await csv.apply(csvPlan.planId, csvPlan.fingerprint);
    await auditDecision(app, 'apply', { standard: {}, sensitive: sensitiveImport });
    const csvNative = await importedHistory(app, csv, csvPlan, csvCompleted);
    await rollbarByAgent(app);
    const historicalCompleted = await detailed.apply(historical.planId, historical.fingerprint);
    await auditDecision(app, 'apply', { standard: {}, sensitive: sensitiveImport });
    await importedHistory(app, detailed, historical, historicalCompleted);

    const mixed = await detailed.plan(detailedBundle(organization, { history: true, people: true, rules: true }), { catchup: true });
    assert.equal(mixed.counts.rejected, 0);
    assert.deepEqual(mixed.roster, { active: 1, held: 1, existing: 0 });
    await refused(await detailed.post('apply', applyInput(mixed)), 403, 'policy_blocked');
    assert.deepEqual((await app.json('/api/organization')).members, nativeDirectory.members);
    assert.deepEqual(await app.json(rules(detailedProject)), []);

    await app.adopt(policy({ access: true }));
    await refused(await detailed.post('apply', { ...applyInput(mixed), reviewedFingerprint: '0'.repeat(64) }), 403, 'review_fingerprint_mismatch');
    const mixedCompleted = await detailed.apply(mixed.planId, mixed.fingerprint);
    await auditDecision(app, 'apply', { standard: {}, access: { direction: 'widens' }, sensitive: sensitiveImport });
    await importedHistory(app, detailed, mixed, mixedCompleted);
    await assertNativeDirectory(app, detailedProject, nativeDirectory);
    await approveRules(app, mixed, detailedProject);

    await app.adopt(policy());
    const reverse = { planId: mixed.planId };
    await refused(await detailed.post('undo', reverse), 403, 'policy_blocked');
    assert.equal((await detailed.status(mixed.planId)).job.state, 'completed');
    assert.equal((await app.json(rules(detailedProject))).length, 1);

    await app.adopt(policy({ destructive: true }));
    await refused(await csv.post('undo', reverse), 404, 'plan_not_found');
    await refused(await detailed.post('undo', reverse, { scope: 'spool:issues' }), 403, 'insufficient_scope');
    const foreignBearer = await app.token({ scope:'spool:import', aud:'https://other-installation.example/mcp' });
    await refused(await app.request('/api/rer/import/undo', 'POST', reverse, {
      Cookie:'', Authorization:'Bearer '+foreignBearer, 'X-Import-Source':mixed.namespace,
    }), 401, 'grant_required');
    await refused(await detailed.post('undo', { planId:historical.planId }), 409, 'import_superseded');
    assert.equal((await detailed.status(historical.planId)).job.state, 'completed');
    const driftRoute = `${issues(csvNative.project)}/${csvNative.issue.id}`;
    await app.json(driftRoute, 'PATCH', { state: 'acknowledged', revision: csvNative.issue.revision });
    await refused(await csv.post('undo', { planId: csvPlan.planId }), 409, 'native_edit_conflict');
    assert.equal((await csv.status(csvPlan.planId)).job.state, 'completed');
    assert.equal((await app.json(issues(csvNative.project)))[0].state, 'acknowledged');

    const undone = await detailed.undo(mixed.planId);
    assert.equal(undone.job.id, mixedCompleted.job.id);
    await auditDecision(app, 'undo', { destructive: {} });
    assert.equal((await detailed.undo(mixed.planId)).job.id, undone.job.id);
    assert.deepEqual(await app.json(rules(detailedProject)), []);
    assert.deepEqual((await app.json('/api/organization')).members, nativeDirectory.members);
    assert.equal((await app.json('/api/organization/imports')).proposals.some(row => row.kind === 'member'), false);
    await importedHistory(app, detailed, historical, historicalCompleted);
    await protectsAttachedFeedback(app,detailed,historical,detailedProject);
    const historyUndone = await detailed.undo(historical.planId);
    assert.equal(historyUndone.job.id, historicalCompleted.job.id);
    assert.deepEqual(await app.json(issues(detailedProject)), []);
    assert.equal((await detailed.reconcile(visibility.planId)).ok, true);
    assert.equal((await app.json(issues(csvNative.project)))[0].state, 'acknowledged');
    assert.ok((await projects()).some(row => row.id === unrelatedProject));
    await refusesVisibilityDrift(app, detailed, organization, detailedProject);
    await refusesNewDependencyDuringUndo(app);

    await app.json(business, 'POST', { enabled: false });
    // The owner's off stops new imports; how far one came and its undo stay readable.
    await refused(await detailed.post('plan', { uploadId: crypto.randomUUID() }), 403, 'imports_closed');
    assert.equal((await detailed.post('status', reverse)).status, 200);
    const ownerHistory = (await app.json(business)).history.find(row => row.planId === mixed.planId);
    assert.deepEqual([ownerHistory.jobId, ownerHistory.fingerprint, ownerHistory.state], [undone.job.id, mixed.fingerprint, 'undone']);
    assert.equal(app.relay.length, 0);
    console.log('Paired import policy journey: internal history, visibility, roster, separate rules, and guarded recovery passed.');
  } finally {
    await app.stop();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await policyEffects();
}
