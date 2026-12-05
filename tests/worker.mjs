import {splitStatements} from '../src/modules/portability/sql-text.mjs';
import {registerLegacyMail} from './legacy-mail.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {authBindings} from './auth.mjs';
import {finishProductRun,migrationFailure,workerOutput} from './product-diagnostics.mjs';
import {emittedWorkerOptions} from './worker-options.mjs';

export async function startTestWorker(port, bindings={}, {beforeMigration,deferMigration,initialBuild}={}) {
 let temporary,native,stopping,migrate,minuteCron;
 const origin=`http://127.0.0.1:${port}`,summary=workerOutput();
 const artifactDirectory=resolve('.artifacts'),runId=Date.now();
 // The redacted summary above goes into test errors; the Worker's own text, from synthetic
 // test data only, is kept under .artifacts/worker-output for CI's failure artifact.
 let kept='';
 const output={add(message){summary.add(message);kept=(kept+message).slice(-200_000)},summary:()=>summary.summary()};
 const keep=async()=>{const folder=resolve(artifactDirectory,'worker-output');await mkdir(folder,{recursive:true});await writeFile(resolve(folder,`${port}-${runId}.log`),kept)};
 // Cache the operation, including rejection: concurrent callers must not remove
 // persistence while another caller is still disposing the same native runtime.
 const stop=()=>stopping??=(async()=>{
  const result=await finishProductRun({output,artifactDirectory,runId,cleanup:[
   ['product-worker',async()=>{if(native)try{await native.dispose()}catch(error){output.add(String(error));throw error}}],
   ['temporary-files',async()=>{if(temporary)await rm(temporary,{recursive:true,force:true})}],
   ['worker-output',keep]
  ]});
  if(result.failed)throw new Error('Test Worker cleanup failed: '+JSON.stringify(result));
 })();
 try {
  temporary=await mkdtemp(resolve(tmpdir(),'spool-worker-'));
  const require=createRequire(import.meta.url);
  const miniflare=require(require.resolve('miniflare',{paths:[require.resolve('wrangler/package.json')]}));
  const {Miniflare,convertV4MiniflareOptions,Log,LogLevel}=miniflare;
  const log=new Log(LogLevel.INFO);log.log=message=>output.add(message+'\n');
  const start=async (configPath='dist/server/wrangler.json')=>{
   const {worker,database,triggers}=await emittedWorkerOptions(resolve(configPath),miniflare);
   minuteCron=triggers.find(({schedule})=>schedule==='* * * * *')?.schedule;
   // One native listener owns the actual emitted app, disk assets and migrated D1.
   // Wrangler dev's additional proxy hop is deliberately absent; no HTTP replay.
   const options=convertV4MiniflareOptions({
    ...worker,bindings:{...worker.bindings,...authBindings(origin),...bindings},
    log,handleStructuredLogs:({message})=>output.add(message+'\n'),
    resourcePersistencePath:resolve(temporary,'state/v3'),host:'127.0.0.1',port,
    unsafeTriggerHandlers:triggers.length>0
   });
   // V4 conversion omits cron declarations. Preserve them in Miniflare's native
   // scheduled trigger schema; Wrangler's local scheduling is explicitly manual.
   if(triggers.length)options.workers[0].config.triggers=triggers;
   native=new Miniflare(options);
   await native.ready;
   return database;
  };
  let database=await start(initialBuild);
  try {
   const db=await native.getD1Database(database.binding);registerLegacyMail(origin,db);
   assert.equal((await db.prepare('PRAGMA foreign_keys').first()).foreign_keys,1,'D1 enforces foreign keys');
   const allFiles=(await readdir('migrations/core')).filter(file=>file.endsWith('.sql')).sort();
   if(beforeMigration)assert.ok(allFiles.includes(beforeMigration),'upgrade boundary is an actual migration');
   if(deferMigration)assert.ok(allFiles.includes(deferMigration),'deferred feature migration is actual');
   // The current Worker requires its other additive features. Defer only the
   // feature under test; old-archive separately proves the complete published-schema upgrade.
   const files=allFiles.filter(file=>(!beforeMigration||file<beforeMigration)&&file!==deferMigration);
   // Populated-upgrade journeys run the actual emitted Worker against its previous
   // schema, then apply an actual additive migration to that same live database.
   migrate=async name=>{
    assert.ok(allFiles.includes(name),'only an actual migration can be applied');
    const target=await native.getD1Database(database.binding);
    const queries=splitStatements(await readFile(resolve('migrations/core',name),'utf8')).filter(sql=>!/^PRAGMA foreign_keys\s*=\s*ON;?$/i.test(sql.trim()));
    await target.batch(queries.map(sql=>target.prepare(sql)));
   };
   assert.ok(files.length,'Actual core migrations are required');
   const sources=await Promise.all(files.map(file=>readFile(resolve('migrations/core',file),'utf8')));
   // Only this standalone no-op is skipped, after proving enforcement above.
   // Split each migration into complete SQLite statements before batching.
   const queries=sources.flatMap(splitStatements).filter(sql=>!/^PRAGMA foreign_keys\s*=\s*ON;?$/i.test(sql.trim()));
   await db.batch(queries.map(sql=>db.prepare(sql)));
  }catch(error){error.migration=migrationFailure({status:null,stderr:error?.cause?.message??error?.message});throw error}
  const health=await fetch(origin+'/health');
  try {
   if (health.status !== 200) {
    // Report the fixed readiness queries' native D1 errors, without bindings or row data.
    const db = await native.getD1Database(database.binding);
    for (const table of ['projects', 'alert_scheduler']) {
     try { await db.prepare('SELECT COUNT(*) FROM ' + table).first(); }
     catch (error) { output.add(`Readiness ${table}: ${error?.cause?.message ?? error?.message}\n`); }
    }
   }
   assert.equal(health.status,200,'Emitted Worker health succeeds');
  } finally { await health.body?.cancel(); }
  const scheduled=async time=>{
   assert.ok(minuteCron,'Emitted Worker declares the minute cron');
   // Dispatch to the current Worker generation without the public HTTP trigger proxy.
   const worker=await native.getWorker();
   const result=await worker.scheduled({scheduledTime:new Date(time),cron:minuteCron});
   return Response.json(result,{status:result.outcome==='ok'?200:500});
  };
  return {origin,stop,migrate,scheduled,db:()=>native.getD1Database(database.binding),restart:async build=>{await native.dispose();database=await start(build);},diagnostic:()=>output.summary()};
 }catch(failure){
  output.add(String(failure));
  const result=await finishProductRun({failure,output,artifactDirectory,runId,cleanup:[['test-worker',stop]]});
  throw new Error('Test Worker failed: '+JSON.stringify(result));
 }
}
