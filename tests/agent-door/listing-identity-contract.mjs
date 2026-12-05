import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {agentRuntime} from './runtime.mjs';
import {CATALOGUE} from '../../src/modules/agent-door/conformance/crypto.mjs';

const code=answer=>answer?._meta?.['com.runeditrun/error']?.code;
const disposition=answer=>answer?._meta?.['com.runeditrun/decision']?.disposition;
const policy=rules=>({schema:'rer-agent-policy/1',catalogue:CATALOGUE,rules,spend:{none:true}});

/** Business policy names Spool by its catalogue listing ID (seed.json), while
 * tools keep the spool namespace. A rule written for that namespace keeps its scope. */
export async function listingIdentityContract(){
 const listing=JSON.parse(await readFile(new URL('../../seed.json',import.meta.url),'utf8')).id;
 assert.notEqual(listing,'spool','The listing ID differs from the tool namespace');
 const app=await agentRuntime();
 try{
  const project='listing-identity';
  const created=await app.json('/api/projects','POST',{id:project,name:project});
  await app.json(`/api/projects/${project}/releases`,'POST',{name:'1.0.0',build:'web-1'});
  const captured=await app.json('/api/ingest/'+project,'POST',{version:1,eventId:'listing-identity',release:'1.0.0',build:'web-1',environment:'test',type:'TypeError',
   message:'listing identity',frames:[{file:'https://synthetic.invalid/app.js',line:1,column:0,function:'listing'}],breadcrumbs:[]},{Authorization:'Bearer '+created.ingestKey});
  const issue=async()=>(await app.json(`/api/projects/${project}/issues`)).find(row=>row.id===captured.issue);
  const suppress=async()=>app.call('spool.issues.update',{project,issue:captured.issue,state:'suppressed',revision:(await issue()).revision,idempotency_key:randomUUID()});
  const retention=async()=>{
   const preview=(await app.call('spool.retention.preview',{project,windows:Object.fromEntries(['events','artifacts','feedback','exposures','commits','sessions'].map(type=>[type,30]))})).structuredContent;
   return app.call('spool.retention.update',{project,revision:preview.revision,windows:preview.windows,at:preview.at,token:preview.token,idempotency_key:randomUUID()});
  };

  await app.adopt(policy([{id:'base',class:'*',do:'blocked'},{id:'standard',class:'standard',do:'autonomous'},
   {id:'spool-live',class:'live',seed:listing,do:'autonomous'},{id:'other-destructive',class:'destructive',seed:'uptime',do:'autonomous'}]));
  const live=await suppress();
  assert.equal(disposition(live),'autonomous',`A signed ${listing} live rule admits Spool's live change: ${code(live)}`);
  assert.equal((await issue()).state,'suppressed');
  const unmatched=await retention();
  assert.equal(code(unmatched),'policy_blocked','A destructive change outside the listing rule stays blocked');
  assert.equal(unmatched._meta['com.runeditrun/error'].rule,'base','Another listing\'s rule does not apply to Spool');

  await app.adopt(policy([{id:'base',class:'*',do:'autonomous'},{id:'legacy-destructive',class:'destructive',seed:'spool',do:'blocked'}]));
  const legacy=await retention();
  assert.equal(code(legacy),'policy_blocked','A rule naming the spool namespace keeps restricting Spool');
  assert.equal(legacy._meta['com.runeditrun/error'].rule,'legacy-destructive');

  const usage=(await app.DB.prepare('SELECT DISTINCT seed FROM agent_door_usage').all()).results.map(row=>row.seed);
  assert.deepEqual(usage,['spool'],'New reservations remain visible to predecessor daily limits');
  const audit=await app.json('/agents/api/audit?after=0');
  assert.equal(audit.differs_from_policy,0,'Retained decisions replay under the identity they were made with');
 }finally{await app.stop();}
}
