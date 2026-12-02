import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { bugsnagImportCli } from '../scripts/bugsnag-import.mjs';
import { startTestWorker } from './worker.mjs';
import { freePort } from './admission-runtime.mjs';
import { authBindings, openGate, signIn, testDevKey } from './auth.mjs';
import { launchBrowser } from './browser-launch.mjs';
import { archiveProjection } from './archive.mjs';
import { signPersonaGrant } from '../src/modules/operator-auth/dev/persona-grant.mjs';
import { AuthStore } from '../src/modules/operator-auth/accounts/store.mjs';
import { oaSessions } from '../src/modules/operator-auth/accounts/oa.mjs';
import { configure } from '../src/modules/operator-auth/config.mjs';

const fixture = fileURLToPath(new URL('./fixtures/bugsnag/northstar-data-access-v2.json',import.meta.url));
const expected = {
 organization:[1,1,0], projects:[4,4,0], collaborators:[34,32,2], errors:[48,48,0],
 events:[141,139,2], releases:[17,17,0], stability:[1,0,1], integrations:[1,0,1],
};
const sourceStates = {open:'open',fixed:'resolved',ignored:'suppressed',snoozed:'suppressed',for_review:'open','in progress':'open'};
const packetPath = (project, issue) => `/api/projects/${project}/issues/${issue}/packet`;
const elapsed = time => Math.round(performance.now()-time);

function readApi(origin, cookie) {
 return async (path, method='GET', data, overrides={}) => fetch(origin+path,{
  method,redirect:'manual',headers:{Origin:origin,Connection:'close',...cookie?{Cookie:cookie}:{},...data?{'Content-Type':'application/json'}:{},...overrides},
  ...data?{body:JSON.stringify(data)}:{},
 });
}
async function readJson(request, path) {
 const response = await request(path);
 assert.equal(response.status,200,path);
 return response.json();
}
async function readOutbound(db) {
 const tables=['spool_member_invites','oa_tokens','oa_sessions','credentials','rer_mail_development_outbox','alert_mail_jobs','alert_intents','alert_rules'];
 if (!db) return undefined;
 return Object.fromEntries(await Promise.all(tables.map(async table => [table,(await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n])));
}
async function scopedMember(context,origin,key,email) {
 const grant={as:email,email,expires:Math.floor(Date.now()/1000)+60};
 const signature=await signPersonaGrant(key,origin,grant);
 const response=await readApi(origin)('/__dev/key','POST',{persona:{...grant,signature}});
 assert.equal(response.status,200,'local persona sign-in without an invite or owner gate in the member browser');
 await response.body?.cancel();
 const cookies=response.headers.getSetCookie().map(line=>line.split(';')[0]);
 assert.equal(cookies.length,2,'the app issues a session and its scoped dev admission');
 const session=await readJson(readApi(origin,cookies.join('; ')),'/auth/session');
 assert.equal(session.operator.email,email);
 await installCookies(context,origin,cookies);
}
async function installCookies(context, origin, pairs) {
 await context.addCookies(pairs.map(part=>{
  const separator=part.indexOf('=');
  return {name:part.slice(0,separator),value:part.slice(separator+1),url:origin};
 }));
}
async function testMemberSession(context, db, origin, email) {
 // The emitted Worker intentionally disables dev-session admission. Use its
 // native account store to sign this imported test identity in without mail.
 const bindings=authBindings(origin), store=new AuthStore(db);
 const config=configure({origin,local:true,OWNER_EMAIL:bindings.OWNER_EMAIL,SESSION_SECRET:bindings.SESSION_SECRET,SETUP_TOKEN:bindings.SETUP_TOKEN});
 const sessions=oaSessions({config,store,clock:Date.now});
 const operator=await store.byEmail(email);
 assert.equal(operator?.status,'active');
 const session=await sessions.newSession();
 const record=await store.issue({operatorId:operator.id,expectedVersion:operator.version,session,now:Date.now(),kind:'native'});
 const {cookie}=sessions.completed(session,record,'/app');
 await installCookies(context,origin,[cookie.split(';')[0]]);
}

export async function runNorthstarMoveIn({origin,cookie,key,db}) {
 const bundle=JSON.parse(await readFile(fixture,'utf8'));
 const rows=(kind,project=null)=>bundle.collections.find(c=>c.kind===kind&&c.project===project).pages.flatMap(page=>page.response);
 const req=readApi(origin,cookie);
 const before=await archiveProjection(await req('/api/archive'));
 const outboundBefore=await readOutbound(db);
 const envName='SPOOL_NORTHSTAR_TEST_SESSION';
 process.env[envName]=cookie;
 const cli=(action,...args)=>bugsnagImportCli([action,'--endpoint',origin,'--session-env',envName,...args]);
 let browser;
 try {
  const start=performance.now();
  const plan=await cli('dry-run','--file',fixture);
  const previewMs=elapsed(start);
  const expectedInput=Object.fromEntries(Object.entries(expected).map(([k,[input]])=>[k,input]));
  assert.deepEqual(Object.fromEntries(Object.entries(plan.bugsnagMoveIn.totals).map(([kind,count])=>[kind,count.input])),expectedInput);
  assert.equal(plan.bugsnagMoveIn.totals.collaborators.ready,32);
  assert.equal(plan.bugsnagMoveIn.totals.events.ready,139);
  assert.equal(plan.bugsnagMoveIn.totals.errors.ready,48);
  assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,before.data,'dry run writes no native rows');
  const identityArgs=['--organization',bundle.organization.id,'--plan',plan.planId];
  const reviewed=[...identityArgs,'--fingerprint',plan.fingerprint];
  const approval={planId:plan.planId,reviewedFingerprint:plan.fingerprint};
  await assert.rejects(cli('activate-collaborators',...reviewed),error=>error.status===409);
  const activatePath='/api/operator/import/activate-collaborators';
  const signedOut=readApi(origin);
  const sourceHeader={'X-Import-Source':plan.namespace};
  assert.ok([401,403,404].includes((await signedOut(activatePath,'POST',approval,sourceHeader)).status));
  assert.equal((await req(activatePath,'POST',approval,{...sourceHeader,Origin:'https://foreign.example.com'})).status,401);
  const applyTime=performance.now();
  const applied=await cli('apply',...reviewed);
  const applyMs=elapsed(applyTime);
  assert.equal(applied.job.state,'completed');
  const history=await readJson(req,'/api/organization');
  assert.deepEqual(history.members,before.data.spool_members);
  assert.deepEqual(await readOutbound(db),outboundBefore,'history apply sends and grants nothing');
  await assert.rejects(cli('activate-collaborators',...reviewed.slice(0,-1),'0'.repeat(64)),error=>error.status===409);
  const activateTime=performance.now();
  const activated=await cli('activate-collaborators',...reviewed);
  const activateMs=elapsed(activateTime);
  assert.equal(activated.created,32);
  assert.deepEqual(await readOutbound(db),outboundBefore,'activation has no invitations, sessions, keys, rules or outbound work');
  const reconcileTime=performance.now();
  const report=await cli('reconcile',...identityArgs);
  const reconcileMs=elapsed(reconcileTime);
  assert.equal(report.ok,true);
  assert.deepEqual(Object.fromEntries(Object.entries(report.bugsnagMoveIn.totals).map(([kind,count])=>[kind,[count.input,count.carried,count.notCarried]])),expected);
  assert.equal(report.bugsnagMoveIn.dispositions.filter(x=>x.state==='not_carried').every(x=>x.reason),true);
  assert.deepEqual(report.bugsnagMoveIn.dispositions.filter(x=>x.kind==='events'&&x.state==='not_carried').map(x=>x.reason).sort(),[
   'Full Bugsnag event report with exceptions required.',
   'Identical page duplicate; one native record per source ID.',
  ]);
  for (const field of ['title','linked_issues','assigned_collaborator_id','discarded','status','app']) {
   assert.ok(report.bugsnag.losses.some(row=>row.field===field),`receipt names ${field} conversion`);
  }
  assert.ok(report.bugsnag.omissions.some(reason=>reason.includes('permanently deleted')));
  assert.equal(report.bugsnag.projects.find(p=>p.stability.length).stability[0].timeline.length,2);
  assert.ok(report.bugsnag.projects.every(p=>p.releases.every(r=>r.crashFreeRate===null)));
  const native=await archiveProjection(await req('/api/archive'));
  const {data}=native;
  assert.deepEqual([data.projects.length,data.releases.length,data.issues.length,data.events.length],[4,17,48,139]);
  assert.deepEqual([data.health_sessions.length,data.health_aggregates.length,data.alerts.length],[0,0,0]);
  const ownerRoster=await readJson(req,'/api/organization');
  assert.equal(ownerRoster.organization.name,bundle.organization.name);
  assert.equal(ownerRoster.organization.created,Date.parse(bundle.organization.created_at));
  assert.equal(ownerRoster.members.filter(row=>row.role!=='owner'&&row.operatorStatus==='active').length,32);
  assert.equal(ownerRoster.invites.length,0);
  assert.equal(report.undo.reasonCode,'bugsnag_roster_project_in_use');
  await assert.rejects(cli('undo',...identityArgs),error=>error.status===409&&error.code==='bugsnag_roster_project_in_use');
  assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,native.data,'roster-bound undo refuses before reversing evidence');

  const repeatTime=performance.now();
  const repeat=await cli('dry-run','--file',fixture);
  assert.equal(repeat.planId,plan.planId);
  assert.equal((await cli('apply',...reviewed)).job.id,applied.job.id);
  assert.equal((await cli('activate-collaborators',...reviewed)).created,0);
  assert.deepEqual((await cli('reconcile',...identityArgs)).bugsnagMoveIn,report.bugsnagMoveIn);
  assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,native.data,'the complete second run leaves the native archive unchanged');
  assert.deepEqual(await readOutbound(db),outboundBefore);
  const repeatMs=elapsed(repeatTime);

  // Read five groups through the APIs that render their screens, with the
  // actual member session and its project scopes independently checked.
  const spotTime=performance.now();
  const [webSource,androidSource,portalSource]=rows('projects');
  const sourceMember=rows('collaborators')[0];
  const member=ownerRoster.members.find(row=>row.email===sourceMember.email);
  assert.deepEqual([member.name,member.role,member.operatorStatus,member.state,member.created],
   [sourceMember.name,'member','active','active',Date.parse(sourceMember.created_at)]);
  const web=data.projects.find(p=>p.name===webSource.name),android=data.projects.find(p=>p.name===androidSource.name);
  const portal=data.projects.find(p=>p.name===portalSource.name);
  assert.deepEqual(ownerRoster.grants.filter(g=>g.member===member.id).map(g=>[g.project,g.role]).sort(),
   [[web.id,'member'],[android.id,'member']].sort());
  const release=data.releases.find(r=>r.project===android.id&&r.name==='3.10.1@production+801');
  assert.deepEqual([release.build,release.created],['801',Date.parse(rows('releases',androidSource.id)[1].release_time)]);
  browser=await launchBrowser();
  const ownerContext=await browser.newContext();
  await openGate(ownerContext,origin,key);
  await installCookies(ownerContext,origin,cookie.split('; '));
  const memberContext=await browser.newContext();
  if (db) await testMemberSession(memberContext,db,origin,sourceMember.email);
  else await scopedMember(memberContext,origin,key,sourceMember.email);
  const memberProjects=await memberContext.request.get(origin+'/api/projects');
  assert.equal(memberProjects.status(),200);
  assert.deepEqual((await memberProjects.json()).map(project=>project.id).sort(),[android.id,web.id].sort());
  assert.equal((await memberContext.request.get(origin+`/api/projects/${portal.id}/issues`)).status(),404);
  assert.ok([401,403,404].includes((await memberContext.request.post(origin+activatePath,{data:approval,headers:{Origin:origin,...sourceHeader}})).status()));
  assert.ok([401,403,404].includes((await signedOut(`/api/projects/${web.id}/issues`)).status));
  const pages=[await ownerContext.newPage(),await memberContext.newPage()];
  const checked=[];
  for (const [sourceProject,destination,index] of [[webSource,web,0],[webSource,web,1],[webSource,web,2],[androidSource,android,3],[androidSource,android,6]]) {
   const sourceError=rows('errors',sourceProject.id)[index];
   const occurrences=[...new Map(rows('events',sourceProject.id).filter(e=>e.error_id===sourceError.id&&e.is_full_report).map(e=>[e.id,e])).values()];
   const sourceTitle=sourceError.error_class+': '+sourceError.message;
   const title=sourceTitle.length>200?sourceTitle.slice(0,199)+'…':sourceTitle;
   const issue=data.issues.find(issue=>issue.project===destination.id&&issue.title===title);
   assert.ok(issue,`visible issue for source ID ${sourceError.id}`);
   assert.deepEqual([issue.state,issue.first_seen,issue.last_seen,issue.count],[
    sourceStates[sourceError.status],Date.parse(sourceError.first_seen),Date.parse(sourceError.last_seen),occurrences.length,
   ]);
   const path=packetPath(destination.id,issue.id), packets=await Promise.all([ownerContext,memberContext].map(async context=>{
    const response=await context.request.get(origin+path);
    assert.equal(response.status(),200);
    return response.json();
   }));
   assert.deepEqual(packets[0],packets[1],'owner and member see the same issue evidence');
   assert.equal(packets[0].events.length,occurrences.length);
   for (const {event,historical,received} of packets[0].events) {
    const [frame]=event.frames;
    const occurrence=occurrences.find(row=>Number(row.exceptions[0].stacktrace[0].column_number)===frame.column);
    assert.ok(occurrence);
    assert.equal(received,Date.parse(occurrence.received_at));
    const exception=occurrence.exceptions[0], sourceFrame=exception.stacktrace[0];
    const build=String(occurrence.app.versionCode??'unspecified');
    assert.deepEqual([historical,event.type,event.environment,event.release,event.build,frame.file,frame.line,frame.function],[
     true,exception.errorClass,occurrence.app.releaseStage,`${occurrence.app.version}@${occurrence.app.releaseStage}+${build}`,
     build,sourceFrame.file,sourceFrame.line_number,sourceFrame.method,
    ]);
    if (sourceError.message.length<200) assert.equal(event.message,sourceError.message);
    else assert.ok(sourceError.message.startsWith(event.message.replace(/…$/,''))&&event.message.length>0);
   }
   for (const page of pages) {
    await page.goto(origin+`/projects/${destination.id}/issues/${issue.id}`);
    await page.getByText(title,{exact:true}).first().waitFor();
    await page.getByText(occurrences[0].exceptions[0].stacktrace[0].method,{exact:true}).first().waitFor();
   }
   checked.push(sourceError.id);
  }
  console.log(JSON.stringify({moveIn:'northstar',counts:expected,ms:{preview:previewMs,apply:applyMs,activate:activateMs,reconcile:reconcileMs,repeat:repeatMs,spotCheck:elapsed(spotTime)},spotChecked:checked}));
 } finally {
  delete process.env[envName];
  await browser?.close();
 }
}

export async function bugsnagMoveInFlow() {
 const worker=await startTestWorker(await freePort());
 try {
  await runNorthstarMoveIn({origin:worker.origin,cookie:await signIn(worker.origin),key:testDevKey,db:await worker.db()});
 } finally { await worker.stop(); }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) await bugsnagMoveInFlow();
