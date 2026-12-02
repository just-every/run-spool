import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { bugsnagDoorClient } from '../scripts/bugsnag-import.mjs';
import { bugsnagFixture } from './fixtures/bugsnag/organization.mjs';
import { startTestWorker } from './worker.mjs';
import { signIn } from './auth.mjs';
import { freePort } from './admission-runtime.mjs';

const rows = (bundle,kind,project) => bundle.collections.find(c=>c.kind===kind && c.project===project).pages[0].response;
const person = (id,email) => ({
 id,email,name:'Cedar Collaborator',created_at:'2025-10-01T08:00:00Z',is_admin:false,pending_invitation:false,paid_for:true,
 project_roles:{web:'project_member'},project_ids:['web'],
});
const roster = (bundle,members) => bundle.collections.push({kind:'collaborators',project:null,pages:[{cursor:null,nextCursor:null,response:members}]});

async function journey(run) {
 const worker=await startTestWorker(await freePort());
 try {
  const bundle=bugsnagFixture(), cookie=await signIn(worker.origin), db=await worker.db();
  const client=bugsnagDoorClient({endpoint:worker.origin,cookie,organization:bundle.organization.id});
  const plan=(catchup=false)=>client.plan(Buffer.from(JSON.stringify(bundle)),{catchup});
  const apply=p=>client.apply(p.planId,p.fingerprint);
  const activate=p=>client.call('activate-collaborators',{planId:p.planId,reviewedFingerprint:p.fingerprint});
  await run({bundle,db,client,plan,apply,activate,origin:worker.origin,cookie});
 } finally { await worker.stop(); }
}

export const cases = {
 async projectReference() {
  await journey(async ({bundle,plan})=>{
   const events=rows(bundle,'events','web');
   for (const event of events) {
    delete event.project_id;
    event.project_url='https://api.bugsnag.com/projects/android';
   }
   await assert.rejects(plan(),error=>error.status===422);
  });
 },
 async organizationWithoutRoster() {
  await journey(async ({bundle,db,plan,apply,activate,client})=>{
   const p=await plan();
   await apply(p);
   await activate(p);
   const org=await db.prepare('SELECT name,created FROM spool_organizations').first();
   assert.deepEqual(org,{name:bundle.organization.name,created:Date.parse(bundle.organization.created_at)});
   assert.equal((await client.reconcile(p.planId)).bugsnagMoveIn.totals.organization.carried,1);
  });
 },
 async optionalName() {
  await journey(async ({bundle,db,plan,apply,activate})=>{
   const row=person('user-one','one@example.com');
   delete row.name;
   roster(bundle,[row]);
   const p=await plan();
   await apply(p);
   const result=await activate(p);
   assert.equal(result.created,1);
   assert.deepEqual(await db.prepare('SELECT status FROM oa_operators WHERE email=?').bind(row.email).first(),{status:'active'});
   assert.ok(result.collaborators.find(r=>r.state==='active').warnings.length);
  });
 },
 async changedAddress() {
  await journey(async ({bundle,db,plan,apply,activate})=>{
   const original=person('user-one','one@example.com');
   roster(bundle,[original]);
   const p=await plan(); await apply(p); await activate(p);
   original.email='renamed@example.com';
   rows(bundle,'collaborators',null).push(person('user-two','two@example.com'));
   const next=await plan(true); await apply(next);
   const result=await activate(next);
   assert.equal(result.created,1);
   assert.equal(result.collaborators.find(r=>JSON.parse(r.sourceId)[2]===original.id).state,'not_carried');
   assert.deepEqual((await db.prepare("SELECT email FROM oa_operators WHERE role='member' ORDER BY email").all()).results.map(r=>r.email),['one@example.com','two@example.com']);
  });
 },
 async nativeEdit() {
  await journey(async ({db,client,plan,apply})=>{
   const p=await plan(); await apply(p);
   await db.prepare("UPDATE projects SET name='Owner renamed project' WHERE name='Cedar web shop'").run();
   const receipt=await client.reconcile(p.planId);
   assert.equal(receipt.ok,false);
   assert.equal(receipt.bugsnagMoveIn.totals.projects.carried,1);
   assert.equal(receipt.bugsnagMoveIn.totals.projects.notCarried,1);
   assert.ok(receipt.bugsnagMoveIn.dispositions.find(r=>r.kind==='projects'&&r.state==='not_carried').reason);
  });
 },
 async addedOccurrence() {
  await journey(async ({bundle,db,client,plan,apply})=>{
   const p=await plan(); await apply(p);
   const events=rows(bundle,'events','android');
   events.push({...events[0],id:'later-occurrence'});
   const update=await plan(true); await apply(update);
   assert.equal((await client.reconcile(update.planId)).ok,true);
   const issue=await db.prepare("SELECT i.count,(SELECT COUNT(*) FROM events e WHERE e.issue=i.id) actual FROM issues i JOIN projects p ON p.id=i.project WHERE p.name='Cedar Android shop'").first();
   assert.deepEqual(issue,{count:2,actual:2});
  });
 },
 async ambiguousAddress() {
  await journey(async ({bundle,db,plan,apply,activate})=>{
   const row=person('user-one','one@example.com');
   roster(bundle,[row,{...row,id:'user-two',pending_invitation:true}]);
   const p=await plan(); await apply(p);
   assert.equal((await activate(p)).created,0);
   assert.equal(await db.prepare("SELECT id FROM oa_operators WHERE role='member'").first(),null);
  });
 },
 async existingProject() {
  await journey(async ({db,bundle,plan,apply,activate})=>{
   await db.prepare("INSERT INTO projects(id,name,created) VALUES('local','Existing native project',0)").run();
   roster(bundle,[person('user-one','one@example.com')]);
   const p=await plan(); await apply(p); await activate(p);
   assert.ok(await db.prepare("SELECT organization FROM spool_project_teams WHERE project='local'").first());
   assert.equal(await db.prepare("SELECT member FROM spool_project_grants WHERE project='local'").first(),null);
  });
 },
 async rejectedProject() {
  await journey(async ({db,bundle,plan,apply,activate,client})=>{
   const initial=await plan(); await apply(initial);
   rows(bundle,'projects',null)[0].created_at='invalid';
   roster(bundle,[person('user-one','one@example.com')]);
   const p=await plan(true); await apply(p);
   const result=await activate(p);
   const personRow=result.collaborators.find(r=>JSON.parse(r.sourceId)[2]==='user-one');
   assert.equal((await client.reconcile(p.planId)).bugsnagMoveIn.totals.projects.notCarried,1);
   assert.equal(personRow.grants.length,0);
   assert.equal(await db.prepare('SELECT member FROM spool_project_grants').first(),null);
  });
 },
 async secondOrganization() {
  await journey(async ({bundle,db,plan,apply,activate,origin,cookie})=>{
   roster(bundle,[person('user-one','one@example.com')]);
   const first=await plan(); await apply(first); await activate(first);
   const second=bugsnagFixture();
   second.organization.id='another-source';
   for(const project of rows(second,'projects',null)) project.organization_id=second.organization.id;
   roster(second,[person('user-two','two@example.com')]);
   const other=bugsnagDoorClient({endpoint:origin,cookie,organization:second.organization.id});
   const p=await other.plan(Buffer.from(JSON.stringify(second)));
   await other.apply(p.planId,p.fingerprint);
   const result=await other.call('activate-collaborators',{planId:p.planId,reviewedFingerprint:p.fingerprint});
   assert.equal(result.created,0);
   assert.equal((await other.reconcile(p.planId)).bugsnagMoveIn.totals.organization.notCarried,1);
   assert.equal(await db.prepare('SELECT id FROM oa_operators WHERE email=?').bind('two@example.com').first(),null);
  });
 },
 async serviceBoundUndo() {
  await journey(async ({db,plan,apply,activate,client,bundle})=>{
   roster(bundle,[person('user-one','one@example.com')]);
   const p=await plan(); await apply(p); await activate(p);
   const organization=(await db.prepare('SELECT id FROM spool_organizations').first()).id;
   const project=(await db.prepare("SELECT id FROM projects WHERE name='Cedar Android shop'").first()).id;
   await db.batch([
    db.prepare('DELETE FROM spool_project_grants'),
    db.prepare("INSERT INTO spool_service_accounts VALUES('review-service',?,'Imported project service','owner','active',1,0)").bind(organization),
    db.prepare("INSERT INTO spool_service_scopes VALUES('review-service',?,'agent')").bind(project),
   ]);
   const before=(await db.prepare('SELECT COUNT(*) n FROM events').first()).n;
   assert.equal((await client.reconcile(p.planId)).undo.available,false);
   await assert.rejects(client.undo(p.planId),error=>error.status===409 && error.code==='bugsnag_roster_project_in_use');
   assert.equal((await client.status(p.planId)).job.state,'completed');
   assert.equal((await db.prepare('SELECT COUNT(*) n FROM events').first()).n,before);
  });
 },
 async invalidApproval() {
  await journey(async ({origin,cookie,bundle})=>{
   const response=await fetch(origin+'/api/operator/import/activate-collaborators',{method:'POST',
    headers:{Cookie:cookie,Origin:origin,'X-Import-Source':'bugsnag-org:'+bundle.organization.id,'Content-Type':'application/json'},body:'[]'});
   assert.equal(response.status,400);
   assert.equal((await response.json()).error,'invalid_roster_review');
  });
 },
 async importProfile() {
  await journey(async ({bundle,db,client,plan,apply,activate})=>{
   bundle.organization.name='Cedar '.repeat(24).trimEnd();
   roster(bundle,[person('user-one','one@example.com')]);
   const p=await plan(); await apply(p);
   assert.equal((await activate(p)).created,1);
   const org=await db.prepare('SELECT name FROM spool_organizations').first();
   assert.ok(org.name.length<=120 && org.name.startsWith('Cedar'));
   const report=await client.reconcile(p.planId);
   assert.ok(report.bugsnagMoveIn.dispositions.find(r=>r.kind==='organization').reason);
  });
 },
 async backendEvidence() {
  await journey(async ({bundle,db,plan,apply})=>{
   const event=rows(bundle,'events','android')[0];
   event.app.type='rails';
   event.exceptions[0].stacktrace=[{method:'create',file:'checkout.rb',line_number:57}];
   const p=await plan(); await apply(p);
   const row=await db.prepare("SELECT payload FROM events e JOIN projects p ON p.id=e.project WHERE p.name='Cedar Android shop'").first();
   const evidence=JSON.parse(row.payload);
   assert.deepEqual([evidence.sentry.platform,evidence.frames[0]?.file,evidence.frames[0]?.line],['rails','checkout.rb',57]);
  });
 },
 async mobileEvidence() {
  await journey(async ({bundle,db,plan,apply})=>{
   const event=rows(bundle,'events','android')[0];
   event.app.type='ios';
   event.exceptions[0].stacktrace=[{method:'submit',file:'Checkout.swift',line_number:57}];
   event.threads=[{id:'1',name:'Main',error_reporting_thread:true,state:'running',stacktrace:[]}];
   const p=await plan(); await apply(p);
   const row=await db.prepare("SELECT payload FROM events e JOIN projects p ON p.id=e.project WHERE p.name='Cedar Android shop'").first();
   const evidence=JSON.parse(row.payload);
   assert.deepEqual([evidence.frames[0]?.file,evidence.frames[0]?.line,evidence.frames[0]?.column,evidence.sentry.threads[0].crashed,evidence.sentry.threads[0].state],['Checkout.swift',57,null,true,'running']);
  });
 },
};
export async function bugsnagReconciliationFlow() {
 for(const check of Object.values(cases)) await check();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) await bugsnagReconciliationFlow();
