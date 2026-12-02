import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withFirstRun } from '../src/modules/first-run/index.mjs';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { migrationEvidence } from './migration-evidence.mjs';
import { splitStatements } from '../src/modules/portability/sql-text.mjs';

const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions } = require(require.resolve('miniflare', {paths:[require.resolve('wrangler/package.json')]}));
// Call the installer directly to exercise retries and races across distinct content hashes.
const entry = `
 import { applyFirstRun } from './src/domain/first-run';
 import { withFirstRun } from './src/modules/first-run/index.mjs';
 import { dispatchMail } from './src/domain/alerts/mail';
 import { expandMailIntents } from './src/domain/alerts/mail-expansion';
 import { authorizedDestination } from './src/domain/alerts/destinations.server';
 import { assignShortId } from './src/domain/short-ids/assign';
 import { admissionAlerts } from './src/domain/alerts/admission';
 export default { async fetch(request,env) {
  const input=await request.json();
  if(input.hook) {
   const worker=withFirstRun({fetch:()=>new Response(null,{status:204})},{content:input.company,apply:applyFirstRun});
   return worker.fetch(request,{...env,RER_DEMO:input.demo?'1':'0'});
  }
  if(input.dispatch) {
   await dispatchMail(env,Date.now());
   return new Response(null,{status:204});
  }
  if(input.admission) {
   await env.DB.batch([...assignShortId(env.DB,input.admission.project,input.admission.issue,1),...admissionAlerts(env.DB,input.admission).statements]);
   return new Response(null,{status:204});
  }
  if(input.alert) {
   const intent=await env.DB.prepare('SELECT * FROM alert_intents WHERE alert_id=?').bind(input.alert).first();
   if(input.queue) {
    const mailEnv = input.relay ? {...env,MAIL_PROVIDER:'rer',MAIL_RELAY_URL:'https://relay.example.test/',MAIL_API_KEY:crypto.randomUUID()} : env;
    await expandMailIntents(mailEnv,[intent],Date.now());
   }
   return Response.json((await authorizedDestination(env,intent)).recipient);
  }
  await applyFirstRun({...env,ALERT_DESTINATIONS:input.destinationSetting ?? JSON.stringify(input.destinations??[])},input.company);
  return new Response(null,{status:204});
 } };`;
const script = (await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,
 format:'esm',platform:'neutral',mainFields:['module','main'],plugins:[migrationEvidence],external:['node:*','cloudflare:*'],conditions:['workerd','worker','browser']})).outputFiles[0].text;
const files = (await readdir('migrations/core')).filter(file => file.endsWith('.sql')).sort();
const sql = (await Promise.all(files.map(file => readFile('migrations/core/'+file,'utf8')))).flatMap(splitStatements)
 .filter(statement => !/^PRAGMA foreign_keys\s*=\s*ON;?$/i.test(statement.trim()));

async function withDatabase(check) {
 const runtime = new Miniflare(convertV4MiniflareOptions({port:0,modules:true,script,
  compatibilityDate:'2026-09-08',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],
  bindings:{AUTH_LOCAL:'true',AUTH_ORIGIN:'http://localhost',MAIL_PROVIDER:'development',MAIL_FROM:'spool@example.com',
   ALERT_DESTINATION_HASH_KEY:Buffer.alloc(32,1).toString('base64')}}));
 try {
  const db = await runtime.getD1Database('DB');
  await db.batch(sql.map(statement => db.prepare(statement)));
  const call = body => runtime.dispatchFetch('http://localhost/', {method:'POST',body:JSON.stringify(body)});
  await check(db,call);
 } finally { await runtime.dispose(); }
}

async function captureIssue(db,call,project,id,title) {
 await db.batch([
  db.prepare(`INSERT INTO issues(id,project,fingerprint,algorithm,title,count,first_seen,last_seen)
   VALUES(?,?,?,'js-frame-v1',?,1,1,1)`).bind(id,project,id,title),
  db.prepare(`INSERT INTO events(id,occurrence,project,issue,release,release_seq,build,environment,payload,digest,diagnostic,received)
   VALUES(?,'first',?,?,'v1',1,'one','local','{}','digest','{}',1)`).bind(id,project,id),
 ]);
 assert.equal((await call({admission:{alertId:id,project,issue:id,eventId:id,
  occurrence:'first',release:'v1',build:'one',sequence:1,time:1}})).status,204);
 assert.equal(await db.prepare('SELECT kind FROM alerts WHERE id=?').bind(id).first('kind'),'new_issue');
}

const company = {name:'Cedar Loom',website:'https://cedar.example.com/store',email:'contact@example.com'};
await test('a website-named project can queue a long first error for the managed relay', () => withDatabase(async (db,call) => {
 const profile = {website:'https://monitoring.copper-finch.example.com'};
 assert.equal((await call({hook:true,company:profile})).status,204);
 const project = await db.prepare('SELECT id FROM projects').first('id');
 await db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,created_at) VALUES('owner','owner@example.com','Owner','owner','active',1)").run();
 const title = 'Failed to load the requested page. '.repeat(6);
 await captureIssue(db,call,project,'first-relay-error',title);
 assert.equal((await call({alert:'first-relay-error',queue:true,relay:true})).status,200);
 const job = await db.prepare('SELECT message FROM alert_mail_jobs').first();
 assert.ok(job,'the first error passes the relay validation and enters the queue');
 const message = JSON.parse(job.message);
 assert.ok(message.subject.includes(project.toUpperCase()+'-1'));
 assert.ok(message.subject.length <= 200);
 assert.ok(message.text.includes(title.trim()));
 assert.deepEqual(message.to,['owner@example.com']);
}));

await test('the same Worker can serve a second database with its own applied marker', () => withDatabase(async first => {
 await withDatabase(async second => {
  const worker = withFirstRun({fetch:() => new Response()}, {content:company,apply:async env => {
   await env.DB.prepare("INSERT INTO projects VALUES('sample','Sample',1)").run();
  }});
  for (const db of [first, second]) {
   await worker.fetch(new Request('http://localhost/'), {DB:db});
   assert.equal(await db.prepare('SELECT name FROM projects').first('name'),'Sample');
   assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM rer_first_run').first('n'),1);
  }
 });
}));

await test('cancelling a restore leaves the same company setup eligible for retry', () => withDatabase(async (db,call) => {
 const apply = () => call({hook:true,company});
 await db.prepare("INSERT INTO rer_portability_state(id,source_identity,import_job) VALUES(1,'source','restore')").run();
 assert.equal((await apply()).status,204);
 assert.equal(await db.prepare('SELECT 1 FROM projects').first(),null);
 await db.prepare('UPDATE rer_portability_state SET import_job=NULL WHERE id=1').run();
 assert.equal((await apply()).status,204);
 assert.equal(await db.prepare('SELECT name FROM projects').first('name'),'cedar.example.com');
}));

await test('company setup preserves a completed restore of an empty project list', () => withDatabase(async (db,call) => {
 // A successful restore retains its source epoch even when the archive had no tombstones.
 await db.prepare("INSERT INTO rer_portability_epochs(source,epoch) VALUES('restored-installation',0)").run();
 assert.equal((await call({hook:true,company})).status,204);
 assert.equal(await db.prepare('SELECT 1 FROM projects').first(),null);
 assert.equal(await db.prepare('SELECT 1 FROM alert_rules').first(),null);
}));

await test('an empty optional destinations setting still opens the first project', () => withDatabase(async (db,call) => {
 assert.equal((await call({company,destinationSetting:' '})).status,204);
 assert.equal(await db.prepare('SELECT enabled FROM alert_rules').first('enabled'),1);
}));

await withDatabase(async (db,call) => {
 const apply = () => call({company});
 await db.prepare("CREATE TRIGGER fail_rule BEFORE INSERT ON alert_rules BEGIN SELECT RAISE(ABORT,'interrupted'); END").run();
 assert.equal((await apply()).status,500);
 assert.equal(await db.prepare('SELECT COUNT(*) FROM projects').first('COUNT(*)'),0);
 await db.prepare('DROP TRIGGER fail_rule').run();
 for (const response of await Promise.all([apply(),apply()])) assert.equal(response.status,204);
 const project = await db.prepare('SELECT id,name FROM projects').first();
 assert.deepEqual(project,{id:'cedar-example-com',name:'cedar.example.com'});
 assert.deepEqual((await db.prepare('SELECT actor_kind,action,outcome FROM spool_audit_events').all()).results,
  [{actor_kind:'service',action:'first_run.applied',outcome:'succeeded'}]);
 const initial = await db.prepare('SELECT * FROM alert_rules').first();
 assert.equal(initial.enabled,1);
 assert.deepEqual(JSON.parse(initial.kinds),['new_issue']);
 assert.equal(await db.prepare('SELECT 1 FROM credentials').first(),null);
 assert.equal(await db.prepare('SELECT 1 FROM alert_destination_tests').first(),null);

 // The alert admission used by ingest routes the first event. Its mailbox becomes
 // available only when setup claims the owner.
 const capture = id => captureIssue(db,call,project.id,id,'First error');
 await capture('first-error');
 assert.equal((await call({alert:'first-error'})).status,500);
 await db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,created_at) VALUES('owner','owner@example.com','Owner','owner','active',1)").run();
 assert.equal(await (await call({alert:'first-error',queue:true})).json(),'owner@example.com');
 const job = await db.prepare('SELECT state,message FROM alert_mail_jobs').first();
 assert.equal(job.state,'queued');
 assert.deepEqual(JSON.parse(job.message).to,['owner@example.com']);
 assert.equal((await call({dispatch:true})).status,204);
 assert.deepEqual(await db.prepare('SELECT state,code,attempts FROM alert_mail_jobs').first(),
  {state:'accepted',code:'mail_development',attempts:1});

 await capture('later-error');
 assert.equal(await (await call({alert:'later-error',queue:true})).json(),'owner@example.com');
 await db.prepare("UPDATE oa_operators SET email='verified@example.com' WHERE id='owner'").run();
 assert.equal(await (await call({alert:'later-error'})).json(),'verified@example.com');
 assert.equal((await call({dispatch:true})).status,204);
 assert.deepEqual((await db.prepare('SELECT state,attempts FROM alert_mail_jobs ORDER BY id').all()).results,
  [{state:'accepted',attempts:1},{state:'blocked',attempts:0}]);
 assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM rer_mail_development_outbox').first('n'),0);
 await test('the installer route requires one unambiguous active owner', async () => {
  await db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,created_at) VALUES('other','other@example.com','Other','owner','active',2)").run();
  try {
   assert.equal((await call({alert:'first-error'})).status,500);
  } finally {
   await db.prepare("DELETE FROM oa_operators WHERE id='other'").run();
  }
 });
 await test('a claimed job checks the owner again at transport handoff', async () => {
  await capture('owner-handoff');
  assert.equal(await (await call({alert:'owner-handoff',queue:true})).json(),'verified@example.com');
  // Model a verified email change after the claim transaction, before the private send invocation.
  await db.prepare(`CREATE TRIGGER change_owner_after_claim AFTER INSERT ON spool_audit_events
   WHEN NEW.action='notification.attempt' AND NEW.outcome='started' BEGIN
    UPDATE oa_operators SET email='current@example.com' WHERE id='owner'; END`).run();
  assert.equal((await call({dispatch:true})).status,204);
  assert.deepEqual(await db.prepare(`SELECT j.state,j.code FROM alert_mail_jobs j JOIN alert_intents i ON i.id=j.id
   WHERE i.alert_id='owner-handoff'`).first(),{state:'blocked',code:'recipient_authority_changed'});
 });
 await db.prepare("UPDATE projects SET name='Edited by owner'").run();
 await db.prepare("UPDATE alert_rules SET enabled=0,name='My rule'").run();
 assert.equal((await call({company:{name:'Different company'}})).status,204);
 assert.equal(await db.prepare('SELECT name FROM projects').first('name'),'Edited by owner');
 assert.deepEqual(await db.prepare('SELECT enabled,name FROM alert_rules').first(),{enabled:0,name:'My rule'});
});

await withDatabase(async (db,call) => {
 await db.prepare("INSERT INTO projects VALUES('cedar-example-com','Owner project',1)").run();
 assert.equal((await call({company})).status,204);
 assert.deepEqual(await db.prepare('SELECT * FROM projects').first(),{id:'cedar-example-com',name:'Owner project',created:1});
 assert.equal(await db.prepare('SELECT 1 FROM alert_rules').first(),null);
 assert.equal(await db.prepare('SELECT 1 FROM spool_audit_events').first(),null);
});

await withDatabase(async (db,call) => {
 const destinations=[{project:'cedar-loom',id:'existing',label:'Existing mailbox',channel:'mail',recipient:'team@example.com'}];
 assert.equal((await call({company:{name:'Cedar Loom'},destinations})).status,204);
 assert.deepEqual(await db.prepare('SELECT id,name FROM projects').first(),{id:'cedar-loom',name:'Cedar Loom'});
 assert.equal(await db.prepare('SELECT 1 FROM alert_destinations').first(),null);
 assert.equal(await db.prepare('SELECT 1 FROM alert_rules').first(),null);
});
await withDatabase(async (db,call) => {
 const apply = (profile, demo=false) => call({hook:true,company:profile,demo});
 const profile = {...company,projectName:'Café Compass'};
 await db.prepare(`INSERT INTO rer_portability_state(id,source_identity,import_job) VALUES(1,'source','restore')
  ON CONFLICT(id) DO UPDATE SET import_job='restore'`).run();
 assert.equal((await call({company:profile})).status,204);
 assert.equal(await db.prepare('SELECT 1 FROM projects').first(),null);
 await db.prepare('UPDATE rer_portability_state SET import_job=NULL WHERE id=1').run();
 assert.equal((await apply(profile,true)).status,204);
 assert.equal(await db.prepare('SELECT 1 FROM projects').first(),null);
 assert.equal((await apply({...company,projectName:'  '})).status,500);
 assert.equal(await db.prepare('SELECT 1 FROM rer_first_run').first(),null);
 assert.equal((await apply(profile)).status,204);
 assert.deepEqual(await db.prepare('SELECT id,name FROM projects').first(),{id:'cafe-compass',name:'Café Compass'});
 const marker=await db.prepare('SELECT * FROM rer_first_run').first();
 assert.equal((await apply(profile)).status,204);
 assert.deepEqual((await db.prepare('SELECT * FROM rer_first_run').all()).results,[marker]);
 assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM spool_audit_events WHERE action='first_run.applied'").first('n'),1);
});
console.log('First project, owner-only routing, atomic retry, concurrent setup and owner edits passed.');
