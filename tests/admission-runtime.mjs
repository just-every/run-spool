import { splitStatements } from '../src/modules/portability/sql-text.mjs';
import {registerLegacyMail,withSignInMail} from './legacy-mail.mjs';
import { createRequire } from 'node:module';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer } from 'node:net';
import { authBindings } from './auth.mjs';
import { emittedWorkerOptions } from './worker-options.mjs';

const require = createRequire(import.meta.url);
const miniflare = require(require.resolve('miniflare', {paths: [require.resolve('wrangler/package.json')]}));
const {Miniflare, convertV4MiniflareOptions, Log, LogLevel} = miniflare;
export async function freePort() {
 const server = createServer();
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const port = server.address().port;
 await new Promise(resolve => server.close(resolve));
 return port;
}

/** Run the emitted application with real local D1 and all committed migrations. */
export async function admissionRuntime(extra = {}, {port, deferClaimMigration = false, deferAgentUpgrade = false, hostedMail = false, mailProvider = 'resend', https = false, networkEdge, initialBuild, meterDatabase,deferImportMigrations=[]} = {}) {
 // Hosted auth has a fixed trusted origin, so let workerd bind its transport
 // atomically instead of releasing a probe port before startup or restart.
 port ??= hostedMail ? 0 : await freePort();
 let origin = `${https ? 'https' : 'http'}://127.0.0.1:${port}`;
 let emitted,database,triggers;
 const temporary = await mkdtemp(resolve(tmpdir(), 'spool-admission-'));
 let worker, hostedEntry, hostedSource;
 const trustedOrigin=hostedMail?(extra.RER_OWNER_CLAIM_APP_ORIGIN ?? 'https://spool.example'):origin;
 // Hosted mail is independent of owner-claim pairing. Paired fixtures supply
 // their complete claim ring through extra; do not manufacture partial trust.
 const mailBindings=hostedMail?{AUTH_ORIGIN:trustedOrigin,AUTH_LOCAL:'false',MAIL_PROVIDER:mailProvider,MAIL_API_KEY:mailProvider==='none'?'':'synthetic-provider-key',...(mailProvider==='none'?{MAIL_FROM:''}:{})}:{};
 const configure=async (config='dist/server/wrangler.json')=>{
  ({worker:emitted,database,triggers}=await emittedWorkerOptions(resolve(config),miniflare));
  if(!hostedMail)return;
  const entry=resolve(temporary,'hosted-mail.mjs');hostedEntry=entry;
  const modulePath=JSON.stringify(emitted.modules[1].path);
  // Console requests execute inside the emitted Durable Object, with its own
  // env. Meter that binding per invocation, including simultaneous requests.
  const instrument=meterDatabase?`import {SpoolConsole as BuiltConsole} from ${modulePath};
export class SpoolConsole extends BuiltConsole {
 async fetch(request) {
  const meter=(${meterDatabase.toString()})(this.env.DB);
  const result=await BuiltConsole.prototype.fetch.call({ctx:this.ctx,env:{...this.env,DB:meter.database}},request);
  const response=new Response(result.body,result);
  response.headers.set('X-Fixture-D1',JSON.stringify(meter.metrics));
  return response;
 }
}`:'';
  const outer=meterDatabase?`const meter=(${meterDatabase.toString()})(env.DB);env={...env,DB:meter.database};`:'';
  const reply=meterDatabase?`const inner=JSON.parse(result.headers.get('X-Fixture-D1')||'{}');
  for(const name of Object.keys(meter.metrics))meter.metrics[name]+=inner[name]??0;
  const measured=new Response(result.body,result);measured.headers.set('X-Fixture-D1',JSON.stringify(meter.metrics));return measured;`:'return result;';
  await writeFile(entry,`import application from ${JSON.stringify(emitted.modules[1].path)};export * from ${JSON.stringify(emitted.modules[1].path)};
${instrument}
export default {...application,async scheduled(event,env,ctx){try{return await application.scheduled(event,env,ctx)}catch(error){console.error('Scheduled fixture failure: '+(error?.stack??error)+'; cause='+(error?.cause?.message??'none'));throw error}},async fetch(request,env,ctx){if(new URL(request.url).pathname==='/__fixture/schedule'){const {time}=await request.json();${outer}await application.scheduled({scheduledTime:time,cron:'* * * * *'},env,ctx);return Response.json(${meterDatabase?'meter.metrics':'{}'});}const url=new URL(request.url),headers=new Headers(request.headers);if(headers.get('origin')===url.origin)headers.set('origin',${JSON.stringify(trustedOrigin)});headers.set('host',${JSON.stringify(new URL(trustedOrigin).host)});${outer}const result=await application.fetch(new Request(${JSON.stringify(trustedOrigin)}+url.pathname+url.search,{method:request.method,headers,body:request.body,redirect:'manual'}),env,ctx);${reply}}};`);
  hostedSource=await readFile(entry,'utf8');
  emitted.modules.unshift({type:'ESModule',path:entry});
  emitted.outboundService=async request=>{
   if(request.url!=='https://api.resend.com/emails'){if(networkEdge)return networkEdge(request);throw new Error('Unexpected test network destination');}
   const message=await request.json(),id=request.headers.get('idempotency-key');
   const db=await worker.getD1Database(database.binding);
   await db.prepare('INSERT INTO rer_mail_development_outbox(id,created_at,message) VALUES(?,?,?)').bind(id,Date.now(),JSON.stringify({...message,deliveryId:id})).run();
   return Response.json({id});
  };
 };

 const start = async () => {
  // Use the same emitted graph and Worker-first asset ownership as deployment.
  const options = convertV4MiniflareOptions({
   ...emitted, log: new Log(LogLevel.ERROR),
   bindings: {...emitted.bindings, ...authBindings(origin), ...extra, ...mailBindings},
   resourcePersistencePath: resolve(temporary, 'state'), host: '127.0.0.1', port, https,
   unsafeTriggerHandlers: triggers.length > 0,
  });
  if (triggers.length) options.workers[0].config.triggers = triggers;
  worker = new Miniflare(options);
  origin = (await worker.ready).origin;
 };
 const apply = async files => {
  const db = await worker.getD1Database(database.binding);registerLegacyMail(origin,db);
  for (const file of files) {
   const sql = await readFile(resolve('migrations/core', file), 'utf8');
   const queries = splitStatements(sql).filter(sql => !/^PRAGMA foreign_keys\s*=\s*ON;?$/i.test(sql.trim()));
   await db.batch(queries.map(sql => db.prepare(sql)));
  }
 };
 // The relay privacy and saved-authority migrations build on the table and column 0099 adds, so they are the one deferred upgrade.
 const agentUpgradeFiles=new Set(['0099_agent_custody_replay_relay.sql','0103_agent_door_relay_privacy.sql','0140_agent_saved_authority.sql']);
 try {
  await configure(initialBuild);
  await start();
  const files = (await readdir('migrations/core')).filter(file => file.endsWith('.sql')).sort();
  await apply(files.filter(file => !deferImportMigrations.includes(file) && (!deferClaimMigration || !file.includes('owner_claim')) && (!deferAgentUpgrade || !agentUpgradeFiles.has(file))));
  const db = await worker.getD1Database(database.binding);registerLegacyMail(origin,db);
  const call = (path, value, headers = {}, method = value === undefined ? 'GET' : 'POST') => withSignInMail(origin, path, () => fetch(origin + path, {
   method, redirect: 'manual', headers: {Origin: origin, Connection: 'close', ...(value === undefined ? {} : {'Content-Type': 'application/json'}), ...headers},
   ...(value === undefined ? {} : {body: JSON.stringify(value)}),
  }));
  const runtime = {get origin() {return origin;}, DB: db, call,
   schedule:async time=>{const response=await call('/__fixture/schedule',{time});if(!response.ok)throw new Error('Native scheduled entry failed: '+response.status);return response.json();},
   applyImportMigration:file=>{if(!deferImportMigrations.includes(file))throw new Error('Unknown fixture migration');return apply([file]);},
   // Branch a stopped local database so each build sees identical custody.
   withRetainedBuild:async(config,restore,work)=>{
    await worker.dispose();
    const state=resolve(temporary,'state'),backup=resolve(temporary,'state-backup');
    await cp(state,backup,{recursive:true});
    try {
     await configure(config);await start();runtime.DB=await worker.getD1Database(database.binding);
     return await work();
    } finally {
     await worker.dispose();await rm(state,{recursive:true,force:true});await cp(backup,state,{recursive:true});await rm(backup,{recursive:true});
     await configure(restore);await start();runtime.DB=await worker.getD1Database(database.binding);registerLegacyMail(origin,runtime.DB);
    }
   },
   applyAgentUpgrade:()=>apply(files.filter(file=>agentUpgradeFiles.has(file))),
   applyClaimMigration: () => apply(files.filter(file => file.includes('owner_claim'))),
   setTime: async value => {
    if(!hostedEntry||!Number.isFinite(value))throw new Error('A hosted fixture clock is required');
    const clock=`const NativeDate=Date;globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[${value}]))}static now(){return ${value}}};\n`;
    await worker.dispose();await writeFile(hostedEntry,clock+hostedSource);await start();runtime.DB=await worker.getD1Database(database.binding);registerLegacyMail(origin,runtime.DB);
   },
   setMailProvider: async provider => {
    if(!hostedMail)throw new Error('Hosted configuration required');
    mailBindings.MAIL_PROVIDER=provider;mailBindings.MAIL_API_KEY=provider==='none'?'':'synthetic-provider-key';mailBindings.MAIL_FROM=provider==='none'?'':'auth@localhost.test';
    await runtime.restart();
   },
   restart: async config => {await worker.dispose(); if(config)await configure(config); await start(); runtime.DB = await worker.getD1Database(database.binding);registerLegacyMail(origin,runtime.DB);},
   close: async () => {await worker.dispose(); await rm(temporary, {recursive: true, force: true});},
  };
  return runtime;
 } catch (error) {await worker?.dispose(); await rm(temporary, {recursive: true, force: true}); throw error;}
}
