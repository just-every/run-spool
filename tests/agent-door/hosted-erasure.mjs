import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {autonomousPolicy,heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {hostedDatabase} from '../project-erasure/hosted-d1.mjs';
import {agentRuntime} from './runtime.mjs';

const peer={act:{sub:'reading-agent',name:'Reading agent',specialist:'triage engineer'}};
const code=answer=>answer._meta?.['com.runeditrun/error']?.code;
const done=answer=>{assert.ok(!answer.isError&&!answer.error,JSON.stringify(answer).slice(0,300));return answer.structuredContent;};

// Synthetic occurrences below the public capture limits, so that one erasure needs several bounded steps.
async function plantOccurrences(app,project,count){
 const range=(from,to)=>`WITH RECURSIVE s(i) AS (SELECT ${from} UNION ALL SELECT i+1 FROM s WHERE i<${to-1})`,start=Date.now()-count*1000;
 await app.DB.prepare(`INSERT INTO issues(id,project,algorithm,fingerprint,title,state,first_seen,last_seen,count) ${range(0,count/10)} SELECT printf('%064x',i),?,'synthetic',printf('%064x',i),'Synthetic '||i,'open',?,?,10 FROM s`).bind(project,start,start+count*1000).run();
 for(let from=0;from<count;from+=500)await app.DB.prepare(`INSERT INTO events(id,project,issue,release,release_seq,build,environment,payload,digest,diagnostic,received,occurrence) ${range(from,from+500)} SELECT 'synthetic-'||i,?,printf('%064x',i/10),'1.0.0',1,'web','test','{}','synthetic','{}',?+i*1000,'synthetic-'||i FROM s`).bind(project,start).run();
}

// The agent audit of an installation at work for months, most of it about other projects.
const plantHistory=(app,project,count)=>app.DB.prepare(`INSERT INTO agent_door_audit(id,at,agent,classes,row,evidence) WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM s WHERE i<${count})
 SELECT 'history-'||i,?,'history','[]',json_object('id','history-'||i,'decision','allowed','classes',json('[]'),'about',CASE i%1000 WHEN 0 THEN ? ELSE 'other-project' END),NULL FROM s`).bind(new Date().toISOString(),project).run();

/** An agent erases a small and a large project within hosted D1's limits. The scheduled run alone
 * finishes both, while another agent goes on reading and everything that holds an erasure shows in its receipt. */
export async function hostedErasure(){
 const app=await agentRuntime({},undefined,{meterDatabase:hostedDatabase});
 try{
  await app.adopt();
  let clock=Date.now();
  const sweep=()=>app.schedule(clock+=60_000);
  const receipt=id=>app.json('/api/erasures/'+id);
  const create=async name=>{
   const {id}=done(await app.call('spool.projects.create',{name,idempotency_key:randomUUID()}));
   for(const release of ['1.0.0','1.1.0'])done(await app.call('spool.releases.record',{project:id,name:release,build:'web',idempotency_key:randomUUID()}));
   return id;
  };
  const erase=async project=>{
   const {planHash}=done(await app.call('spool.privacy.preview',{project}));
   const accepted=done(await app.call('spool.privacy.erase',{project,planHash,idempotency_key:randomUUID()}));
   assert.equal(accepted.phase,'deleting');assert.deepEqual(accepted.deleted,{});assert.equal(accepted.stopped,null);
   return accepted;
  };
  const carryOn=(id,overrides)=>app.call('spool.privacy.continue',{id,idempotency_key:randomUUID()},overrides);
  const kept=await create('Kept project');
  // What another agent sees while the project is being erased.
  const elsewhere=async(project,since)=>{
   const listed=done(await app.call('spool.projects.list',{},peer)).items;
   assert.equal(listed.find(row=>row.id===project)?.erasing_since,since,'the list marks the project that is leaving');
   assert.equal(listed.find(row=>row.id===kept).erasing_since,undefined);
   done(await app.call('spool.issues.list',{project:kept},peer));
   const refused=await app.mcp('tools/call',{name:'spool.issues.list',arguments:{project}},peer,'2025-11-25',409);
   assert.deepEqual(refused.error.data,{code:'subject_erasure_in_progress',message:'This project is being erased, so the call did not run.',next:'Leave this project alone and carry on with other work.',project,since},'the refusal names the project and since when');
  };

  // The scheduled run is all it takes: no agent, person or database edit continues it, even after a restart.
  const small=await create('Trial project'),first=await erase(small);
  await elsewhere(small,first.requestedAt);
  await app.restart();
  const spent=await sweep();
  assert.ok(spent.calls<400,`a small erasure and the rest of its scheduled run use ${spent.calls} of 1,000 D1 calls`);
  const finished=await receipt(first.id);
  assert.equal(finished.phase,'complete');assert.deepEqual(finished.deleted,finished.planned);
  assert.ok(!done(await app.call('spool.projects.list',{},peer)).items.some(row=>row.id===small));

  // The same person and agent continue under a renewed consent; nobody else's agent can.
  const second=await erase(await create('Renewed consent'));
  assert.equal(code(await carryOn(second.id,peer)),'not_found');
  assert.equal(done(await carryOn(second.id,{consent:'renewed-consent'})).phase,'complete');
  assert.equal(done(await carryOn(second.id,{consent:'renewed-consent'})).phase,'complete','a finished erasure stays readable');
  assert.equal(code(await carryOn(second.id,peer)),'not_found','only to the agent that asked for it');
  const settings=`/api/projects/${await create('Erased in Settings')}/erasure`,{planHash}=await app.json(settings);
  const personal=await app.json(settings,'POST',{confirm:settings.split('/')[3],planHash});
  assert.equal(code(await carryOn(personal.id)),'not_found','an erasure a person started belongs to no agent');
  await sweep();assert.equal((await receipt(personal.id)).phase,'complete');

  // Pause holds an erasure and says so; ending it lets the scheduled run finish without another request.
  const third=await erase(await create('Paused project'));
  await app.adopt(autonomousPolicy(),{paused:true});
  await sweep();
  const held=await receipt(third.id);
  assert.equal(held.phase,'deleting');assert.deepEqual(held.deleted,{});
  assert.equal(held.stopped.reason,'agents_paused');assert.match(held.stopped.message,/owner can finish it/);
  await sweep();assert.equal((await receipt(third.id)).stopped.since,held.stopped.since,'the receipt keeps the time it was first held');
  // Company policy that now blocks deletion holds it too; one that would only ask first does not take back a yes already given.
  const blocking=autonomousPolicy();blocking.rules=[{id:'no-deletion',class:'destructive',do:'blocked'},...blocking.rules];
  await app.adopt(blocking);await sweep();
  assert.equal((await receipt(third.id)).stopped.reason,'policy_blocked');
  await app.adopt(heldPolicy());await sweep();
  const released=await receipt(third.id);assert.equal(released.phase,'complete');assert.equal(released.stopped,null);
  await app.adopt();

  // A database that cannot carry a step: the receipt says so, the scheduled run leaves it alone for a while, and an owner need not wait.
  const fifth=await erase(await create('Failing database'));
  await app.DB.prepare("CREATE TRIGGER synthetic_outage BEFORE UPDATE ON rer_erasure_operations BEGIN SELECT RAISE(ABORT,'synthetic outage'); END").run();
  await assert.rejects(sweep());
  const failing=await receipt(fifth.id);
  assert.equal(failing.phase,'deleting');assert.deepEqual(failing.deleted,{});assert.equal(failing.stopped.reason,'database_failed');
  await app.DB.prepare('DROP TRIGGER synthetic_outage').run();await sweep();
  assert.equal((await receipt(fifth.id)).stopped.message,failing.stopped.message,'the next run waits as the receipt says');
  assert.equal(done(await carryOn(fifth.id)).phase,'complete');

  // A large project takes several scheduled runs, each within the limits, and is complete only once it is gone.
  const large=await create('Large project');await plantOccurrences(app,large,9000);await plantHistory(app,large,12_000);
  const fourth=await erase(large);
  await elsewhere(large,fourth.requestedAt);
  let runs=0,state;
  do{
   const reading=async()=>{
    assert.ok(done(await app.call('spool.projects.list',{},peer)).items.some(row=>row.id===kept));
    done(await app.call('spool.issues.list',{project:kept},peer));
   };
   const [metrics]=await Promise.all([sweep(),reading()]);
   assert.ok(metrics.calls<700,`scheduled run ${++runs} uses ${metrics.calls} of 1,000 D1 calls`);
   state=await receipt(fourth.id);
   const left=await app.DB.prepare('SELECT count(*) n FROM events WHERE project=?').bind(large).first();
   assert.equal(state.phase==='complete',left.n===0&&state.deleted.events===9000,'complete means gone');
  }while(state.phase!=='complete'&&runs<10);
  assert.equal(state.phase,'complete');assert.ok(runs>1);
  const custody=(await app.DB.prepare('SELECT principal,actor FROM spool_erasure_agents').all()).results;
  assert.ok(custody.length&&custody.every(row=>row.actor==='{}'&&Object.keys(JSON.parse(row.principal)).join()==='person,agent'),'a finished erasure keeps only whose receipt it is');
  console.log(`Hosted erasure: small in one scheduled run (${spent.calls} D1 calls), 9,000 occurrences in ${runs}, other projects readable throughout.`);
 }finally{await app.stop();}
}
