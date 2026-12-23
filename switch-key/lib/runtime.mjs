// The built Worker as it is emitted, on local stores, under the moved clock.
// It runs as an installed Spool does (HTTPS origin, a real mail provider's
// settings), so that mail, Slack and webhooks reach the network edge.
import {mkdtempSync,rmSync} from 'node:fs';
import {readFile,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {splitStatements} from '../../src/modules/portability/sql-text.mjs';
import {emittedWorkerOptions} from '../../tests/worker-options.mjs';
import {movedClock} from './clock.mjs';
import {edge} from './edge.mjs';

const require=createRequire(import.meta.url);
const from=(name,parent)=>require.resolve(name,{paths:[parent]});
export const origin='https://spool.example.com';
const setupToken='synthetic-switch-key-setup-token-for-a-local-build';

// The egress service is another Worker in an installation. This one hands each
// request to the stand-in in this process and hands its answer back.
const egressWorker=`import {WorkerEntrypoint} from 'cloudflare:workers';
export class Egress extends WorkerEntrypoint {
 async send(wire){return await (await this.env.STAND_IN.fetch('http://stand-in/',{method:'POST',body:JSON.stringify(wire)})).json()}
}
export default {fetch(){return new Response(null,{status:404})}};`;

export async function startSpool({setup,start}) {
 const directory=mkdtempSync(resolve(tmpdir(),'spool-switch-key-'));
 const miniflarePath=from('miniflare',require.resolve('wrangler/package.json'));
 const miniflare=require(miniflarePath);
 const realWorkerd=require(from('workerd',miniflarePath)).default;
 const logs=[];
 const clock=movedClock(directory,realWorkerd,start),outside=edge({clock,setup});
 process.env.MINIFLARE_WORKERD_PATH=clock.launcher;
 const {worker,database}=await emittedWorkerOptions(resolve('dist/server/wrangler.json'),miniflare);
 const bindings={...worker.bindings,AUTH_ORIGIN:origin,AUTH_LOCAL:'false',OWNER_EMAIL:setup.owner.email,
  SESSION_SECRET:'synthetic-switch-key-session-secret-32-characters',SETUP_TOKEN:setupToken,
  MAIL_PROVIDER:'resend',MAIL_API_KEY:'synthetic-key-no-provider-call',MAIL_FROM:'spool@example.com',
  ALERT_DESTINATION_HASH_KEY:Buffer.alloc(32,45).toString('base64'),ALERT_PUBLIC_ORIGIN:origin,
  ALERT_DESTINATIONS:JSON.stringify([{id:'pager',project:setup.pager.project,label:setup.pager.label,channel:'webhook',url:setup.pager.url,key:Buffer.alloc(32,7).toString('base64')}])};
 const runtime=new miniflare.Miniflare(miniflare.convertV4MiniflareOptions({
  host:'127.0.0.1',port:0,upstream:origin,handleStructuredLogs:log=>logs.push(log.message),resourcePersistencePath:resolve(directory,'state'),
  workers:[
   {...worker,bindings,outboundService:outside.outbound,serviceBindings:{...worker.serviceBindings,INTEGRATION_EGRESS:{name:'egress',entrypoint:'Egress'}}},
   {name:'egress',modules:[{type:'ESModule',path:'egress.mjs',contents:egressWorker}],compatibilityDate:worker.compatibilityDate,
    serviceBindings:{STAND_IN:async request=>Response.json(outside.send(await request.json()))}},
  ]}));
 const close=async()=>{await runtime.dispose();clock.close();rmSync(directory,{recursive:true,force:true})};
 try {
  await runtime.ready;
  const db=await runtime.getD1Database(database.binding);
  const files=(await readdir('migrations/core')).filter(file=>file.endsWith('.sql')).sort();
  const sources=await Promise.all(files.map(file=>readFile(resolve('migrations/core',file),'utf8')));
  await db.batch(sources.flatMap(splitStatements).filter(q=>!/^PRAGMA foreign_keys\s*=\s*ON;?$/i.test(q.trim())).map(q=>db.prepare(q)));
  const scheduled=await runtime.getWorker();
  const fetchSpool=(path,init={})=>runtime.dispatchFetch(origin+path,{redirect:'manual',...init});
  return {clock,db,fetch:fetchSpool,sent:outside.sent,refused:outside.refused,logs,setupToken,close,
   rows:async(sql,...values)=>(await db.prepare(sql).bind(...values).all()).results,
   /** The cron, at the moved time. */
   tick:()=>scheduled.scheduled({scheduledTime:new Date(Math.floor(clock.now()/60000)*60000),cron:'* * * * *'})};
 }catch(error){await close();throw error}
}
