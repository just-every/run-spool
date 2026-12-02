import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { archiveProjection } from '../archive.mjs';
import { isDeepStrictEqual } from 'node:util';
import { performance } from 'node:perf_hooks';
import { exportCapture } from '../../scripts/sentry-export.mjs';
import { sentryDoorClient, sentryImportCli } from '../../scripts/sentry-import.mjs';
import { admissionRuntime } from '../admission-runtime.mjs';
import { completeRosterSignIn, prepareRosterSignIn } from '../../src/domain/members/first-sign-in.ts';
import { companyPages } from './company-pages.mjs';
import { launchBrowser } from '../browser-launch.mjs';
import { rosterClient } from '../../scripts/sentry-roster.mjs';
import { signIn } from '../auth.mjs';

const fixture = new URL('../fixtures/sentry/lantern-api-capture.json', import.meta.url);
const rows = (bundle, kind, project = null) => bundle.collections.filter(c => c.kind === kind && c.project === project).flatMap(c => c.pages.flatMap(p => p.response));

/** The same assertions run against rer dev and the suite's isolated Worker. */
export async function companyMove({origin, cookie}) {
  const capture = JSON.parse(await readFile(fixture, 'utf8'));
  const {bundle} = exportCapture(capture);
  const bytes = Buffer.from(JSON.stringify(bundle));
  const client = sentryDoorClient({endpoint:origin, cookie});
  async function get(path) {
    const response = await fetch(origin+path, {headers:{Cookie:cookie},redirect:'error'});
    assert.equal(response.status, 200, path);
    return response.json();
  }
  async function snapshot() {
    const response=await fetch(origin+'/api/archive',{headers:{Cookie:cookie}});
    assert.equal(response.status,200);
    return (await archiveProjection(response)).data;
  }
  const start = performance.now();
  const before=await snapshot();
  const plan = await client.plan(bytes);
  assert.equal(plan.counts.rejected, 0);
  assert.equal(plan.counts.duplicates, 5);
  assert.equal((await get('/api/projects')).length, 0);
  assert.ok(isDeepStrictEqual(await snapshot(),before),'review leaves the native archive unchanged');
  const applied=await client.apply(plan.planId, plan.fingerprint);
  const report = await client.reconcile(plan.planId);
  assert.equal(report.ok, true);
  assert.deepEqual(report.counts.byKind, {project:4, release:8, issue:40, event:80, 'import-proposal':56});
  const imported = performance.now();
  const directory = (await get('/api/organization/imports')).proposals;
  const people = directory.filter(row=>row.kind==='member').map(row=>row.payload);
  const teams = directory.filter(row=>row.kind==='team').map(row=>row.payload);
  assert.equal(people.length,48);
  assert.equal(teams.length,4);
  assert.equal(directory.filter(row=>row.kind==='alert').length,4);
  for (const [index, state] of [[0,'active'],[44,'suspended'],[45,'inactive'],[46,'unavailable'],[47,'pending']]) {
    const member = people.find(m=>m.sourceId===String(5000+index));
    const source = rows(bundle,'members').find(m=>m.id===member.sourceId);
    assert.deepEqual([member.name,member.email,member.sourceRole,member.sourceState,member.sourceCreated],
      [source.name,source.email,source.orgRole,state,Date.parse(source.dateCreated)]);
  }
  const blocked=directory.find(row=>row.kind==='member'&&row.payload.sourceState==='suspended');
  assert.equal(blocked.canInvite,false);
  const refusal=await fetch(origin+'/api/organization/imports/'+blocked.id+'/invite',{
    method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:blocked.version})});
  assert.equal(refusal.status,409);
  assert.match((await refusal.json()).error,/inactive or unavailable/);
  const native = await get('/api/projects');
  for(const path of ['/api/organization/imports','/api/projects/'+native[0].id+'/issues']){
    const response=await fetch(origin+path,{redirect:'manual'});
    assert.ok([401,403,404].includes(response.status),'signed-out reads are refused');
  }
  let sampleProject, sampleIssue;
  for (const project of rows(bundle,'projects')) {
    const actual = native.find(p=>p.name===project.name);
    assert.equal(actual.sentry_platform,project.platform);
    assert.equal(actual.created,Date.parse(project.dateCreated));
    const root = '/api/projects/'+actual.id;
    const team = teams.find(t=>t.sourceId===project.teams[0].id);
    const sourceLinks = bundle.collections.find(c=>c.team===team.slug).pages.flatMap(p=>p.response);
    assert.deepEqual(team.memberIds.slice().sort(), sourceLinks.map(m=>m.id).sort());
    assert.deepEqual(team.projects,[actual.id]);
    assert.deepEqual(await get(root+'/keys'),[]);
    const releases=await get(root+'/releases');
    const sourceReleases=rows(bundle,'releases').filter(r=>r.projects[0].slug===project.slug);
    assert.deepEqual(releases.map(r=>r.name).sort(),sourceReleases.map(r=>r.version).sort());
    const issues = await get(root+'/issues');
    assert.equal(issues.length,10);
    for (const j of [0,1,2,7,9]) {
      const issue=rows(bundle,'issues',project.slug)[j];
      const found=issues.find(i=>i.sentry_short_id===issue.shortId);
      const path=root+'/issues/'+found.id;
      assert.deepEqual([found.title,found.state,found.count,found.sentry_count,found.sentry_user_count,found.sentry_assignee,found.first_seen,found.last_seen],
        [issue.title.length>200?issue.title.slice(0,199)+'…':issue.title,
        {unresolved:'open',resolved:'resolved',ignored:'suppressed'}[issue.status],2,Number(issue.count),issue.userCount,
        issue.assignedTo?`${issue.assignedTo.type} · ${issue.assignedTo.name}`:undefined,Date.parse(issue.firstSeen),Date.parse(issue.lastSeen)]);
      const packet=await get(path+'/packet');
      assert.equal(packet.issue.sentry_assignee,found.sentry_assignee);
      assert.equal(packet.issue.sentry_user_count,found.sentry_user_count);
      const expected=rows(bundle,'events',project.slug).filter(e=>e.groupID===issue.id);
      assert.equal(packet.events.length,expected.length);
      for(const {event,received} of packet.events){
        const source=expected.find(e=>e.eventID===event.eventId);
        const frame=source.entries[0].data.values[0].stacktrace.frames[0];
        assert.deepEqual(event.frames[0],{file:frame.filename,line:frame.lineNo,column:frame.colNo-1,function:frame.function});
        assert.equal(received,Date.parse(source.dateCreated));
        assert.equal(event.build,source.dist??'[sentry:no-dist]');
        assert.equal(event.release,source.release.version);
        assert.equal(event.environment,source.environment);
        assert.equal(event.sentry.platform,source.platform);
        for(const tag of source.tags)assert.equal(event.sentry.tags[tag.key],tag.value);
      }
      const sub=(await get(path+'/discussion')).subscription;
      assert.equal(sub.subscribed,issue.isSubscribed);
      assert.equal(sub.explicit,issue.isSubscribed?'subscribed':issue.subscriptionDetails?.disabled?'unsubscribed':null);
      if(!sampleIssue){sampleIssue=found.id;sampleProject=actual.id;}
    }
  }
  const after=await snapshot();
  const same=await client.plan(bytes);
  assert.equal(same.planId,plan.planId);
  assert.equal(same.fingerprint,plan.fingerprint);
  assert.equal((await client.apply(same.planId,same.fingerprint)).job.id,applied.job.id);
  assert.ok(isDeepStrictEqual(await snapshot(),after),'exact replay preserves the entire native archive');
  const repeat=await client.plan(bytes,{catchup:true});
  assert.equal(repeat.summary.created,0);assert.equal(repeat.summary.updated,0);
  await client.apply(repeat.planId,repeat.fingerprint);
  assert.equal((await client.reconcile(repeat.planId)).ok,true);
  assert.deepEqual((await get('/api/organization/imports')).proposals,directory);
  const checked = performance.now();
  process.env.SPOOL_MOVE_SESSION=cookie;
  try {
    for(let pass=0;pass<2;pass++){
      const approval=await sentryImportCli(['approve-rules','--endpoint',origin,'--session-env','SPOOL_MOVE_SESSION','--organization',bundle.organization.slug,'--plan',plan.planId,'--fingerprint',plan.fingerprint]);
      assert.equal(approval.created,4);
    }
  } finally {delete process.env.SPOOL_MOVE_SESSION;}
  for(const project of native){
    const rules=await get('/api/projects/'+project.id+'/alerting/rules');
    assert.equal(rules.length,1);assert.equal(Boolean(rules[0].enabled),false);
  }
  const approved = performance.now();
  const roster=rosterClient(origin,cookie),review=await roster.review(bundle.organization.slug);
  const candidate=review.members.find(row=>row.decision==='admit');
  const admissionPath=origin+'/api/organization/imports/'+candidate.id+'/admit';
  const stale=JSON.stringify({version:candidate.version,sourceRevision:'stale-review'});
  const unauthorized=await fetch(admissionPath,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:stale});
  assert.ok([401,403,404].includes(unauthorized.status));
  const changed=await fetch(admissionPath,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:stale});
  assert.equal(changed.status,200);
  assert.deepEqual(await changed.json(),{status:'held',reason:'review_changed'});
  const receipt=await roster.apply(review);
  const admitted = performance.now();
  assert.deepEqual(receipt.counts,{unchanged:1,admitted:43,held:4});
  assert.deepEqual((await roster.apply(review)).counts,{unchanged:44,held:4});
  const organization=await get('/api/organization');
  assert.equal(organization.organization.name,bundle.organization.name);
  assert.equal(organization.members.length,44);
  for(const person of people.filter(m=>m.sourceState==='active')){
    const native=organization.members.find(m=>m.email===person.email);
    assert.equal(native.state,'active');
    if(person.sourceRole!=='owner'){
      assert.equal(native.name,person.name);
      assert.equal(native.role,person.role);
      assert.equal(native.operator_id,null,'first ordinary sign-in is deferred');
    }
  }
  for(const t of teams){
    for(const p of t.projects)assert.equal(organization.teams.find(row=>row.project===p).team,t.name);
  }
  assert.deepEqual(organization.invites,[]);assert.deepEqual(organization.grants,[]);
  return {sampleProject,sampleIssue,seconds:{move:(imported-start)/1000,fieldChecksAndReplay:(checked-imported)/1000,ruleApprovalAndReplay:(approved-checked)/1000,rosterReviewAndAdmission:(admitted-approved)/1000,rosterReplayAndChecks:(performance.now()-admitted)/1000}};
}

export async function companyMoveFlow() {
  const app=await admissionRuntime({OWNER_EMAIL:'steward@lantern.example.org'});
  try {
    const cookie=await signIn(app.origin);
    const db=app.DB;
    const custody=async()=>Promise.all(['oa_operators','oa_tokens','credentials','spool_project_grants','spool_member_invites','rer_mail_development_outbox'].map(t=>db.prepare('SELECT count(*) AS n FROM '+t).first('n')));
    const before=await custody();
    const result=await companyMove({origin:app.origin,cookie});
    const browser=await launchBrowser();
    try {
      const context=await browser.newContext();
      await context.addCookies(cookie.split('; ').map(pair=>{const at=pair.indexOf('=');return {name:pair.slice(0,at),value:pair.slice(at+1),url:app.origin}}));
      await companyPages(await context.newPage(),app.origin,result.sampleProject);
    } finally {await browser.close();}
    assert.deepEqual(await custody(),before,'migration creates no accounts, grants, invitations, tokens or mail');
    // Exercise first-sign-in SQL inside a transaction that deliberately rolls
    // back. Check native scope and role before the rollback; issue no credential.
    const email='cartographer.1@example.com';
    const member=await db.prepare('SELECT id FROM spool_members WHERE email=?').bind(email).first('id');
    const statements=[];
    const simulation={prepare:db.prepare.bind(db),batch:async batch=>statements.push(...batch)};
    const operator=await prepareRosterSignIn(simulation,email);
    assert.ok(operator);
    statements.push(db.prepare(`INSERT INTO spool_authority_guards(ok) SELECT
      EXISTS(SELECT 1 FROM spool_members m JOIN oa_operators o ON o.id=m.operator_id WHERE m.id=? AND o.email=m.email AND o.role='member')
      AND NOT EXISTS(SELECT 1 FROM spool_project_grants WHERE member=?)`).bind(member,member));
    await completeRosterSignIn(simulation,operator);
    await completeRosterSignIn(simulation,operator);
    statements.push(db.prepare(`INSERT INTO spool_authority_guards(ok) SELECT
      (SELECT version FROM spool_members WHERE id=?)=2
      AND (SELECT count(*) FROM spool_project_grants WHERE member=?)=1
      AND EXISTS(SELECT 1 FROM spool_project_grants g JOIN sentry_import_targets t ON t.kind='project' AND t.id=g.project
       WHERE g.member=? AND g.role='maintainer' AND json_extract(t.source,'$.project')='ledger')`).bind(member,member,member));
    // Reaching the final, deliberate failure proves every preceding guard passed.
    await assert.rejects(db.batch([...statements,db.prepare('INSERT INTO spool_organizations(id,name,created) VALUES(NULL,NULL,NULL)')]),
      /NOT NULL constraint failed: spool_organizations/);
    for(const i of [44,45,46,47])await prepareRosterSignIn({prepare:db.prepare.bind(db),batch:()=>assert.fail('held source identity admitted')},`cartographer.${i}@example.com`);
    assert.deepEqual(await custody(),before,'no account, grant or outbound operation committed by the sign-in simulation');
    console.log('Lantern Atlas: 44 active native memberships, 4 held source people, 4 teams, 4 projects, 8 releases, 4 rule proposals, 40 issues and 80 events; 20 field comparisons and repeat import passed.');
  } finally {await app.close();}
}
