import assert from 'node:assert/strict';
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
 import { routeStatements } from './src/domain/alerts/admission';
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
  if(input.alert) {
   await env.DB.batch(routeStatements(env.DB,input.alert,Date.now()));
   const intent=await env.DB.prepare('SELECT * FROM alert_intents WHERE alert_id=?').bind(input.alert).first();
   if(input.queue)await expandMailIntents(env,[intent],Date.now());
   return Response.json((await authorizedDestination(env,intent)).recipient);
  }
  await applyFirstRun({...env,ALERT_DESTINATIONS:JSON.stringify(input.destinations??[])},input.company);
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

const company = {name:'Cedar Loom',website:'https://cedar.example.com/store',email:'contact@example.com'};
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

 // A saved new-issue alert acquires one delivery intent through native routing. Recipient
 // resolution needs a claimed owner, even though setup can precede that claim.
 await db.batch([
  db.prepare("INSERT INTO issues(id,project,fingerprint,algorithm,title,count,first_seen,last_seen) VALUES('issue',?,'fingerprint','js-frame-v1','First error',1,1,1)").bind(project.id),
  db.prepare("INSERT INTO alerts(id,project,issue,kind,created,payload) VALUES('alert',?,'issue','new_issue',1,?)").bind(project.id,
   JSON.stringify({kind:'new_issue',title:'First error',projectId:project.id,issueId:'issue',release:{name:'v1',build:'one'},occurredAt:new Date(1).toISOString()})),
 ]);
 assert.equal((await call({alert:'alert'})).status,500);
 await db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,created_at) VALUES('owner','owner@example.com','Owner','owner','active',1)").run();
 assert.equal(await (await call({alert:'alert',queue:true})).json(),'owner@example.com');
 const job = await db.prepare('SELECT state,message FROM alert_mail_jobs').first();
 assert.equal(job.state,'queued');
 assert.deepEqual(JSON.parse(job.message).to,['owner@example.com']);
 await db.prepare("UPDATE oa_operators SET email='verified@example.com' WHERE id='owner'").run();
 assert.equal(await (await call({alert:'alert'})).json(),'verified@example.com');
 assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM alert_intents').first('n'),1);
 assert.equal((await call({dispatch:true})).status,204);
 assert.deepEqual(await db.prepare('SELECT state,attempts FROM alert_mail_jobs').first(),{state:'blocked',attempts:0});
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
