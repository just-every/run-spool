// After build:app, run node tests/agent-door/standing-decisions.mjs.
// Real emitted Worker, native queues and approval routes. Only the provider
// edges are intercepted, including verification of the signed webhook.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {alertRuntime,event,rule,setup} from '../alerts/runtime.mjs';
import {receiver} from '../alerts/receiver.mjs';
import {archiveProjection} from '../archive.mjs';
import {followErasure} from '../project-erasure/follow.mjs';

const ask={...autonomousPolicy(),rules:[...autonomousPolicy().rules,{id:'outside',class:'external',do:'approval',approver:['sponsor'],wait:'PT1H'}]};
const mail='spool.workers.alert_mail',hook='spool.workers.alert_webhook',notice='spool.workers.followup';
const idOf=q=>q.summary.target.id;
const queues=`SELECT id,state,code,attempts FROM alert_mail_jobs
 UNION ALL SELECT i.id,d.state,i.code,d.attempts FROM integration_deliveries d JOIN alert_intents i ON i.id=d.id AND d.namespace='spool.'||i.project
 UNION ALL SELECT id,state,code,attempts FROM follow_up_notices`;

async function configure(app) {
 const auth=await setup(app),project='web';
 const {key}=await app.json('/agents/api/keys','POST',{access:'work',days:7,name:'Alert preparation'});
 const call=async(name,input)=>{
  const version='2025-11-25';
  const {result}=await app.json('/mcp','POST',{jsonrpc:'2.0',id:randomUUID(),method:'tools/call',
   params:{name,arguments:{...input,idempotency_key:randomUUID()},_meta:{'io.modelcontextprotocol/protocolVersion':version}}},
   {Cookie:'',Authorization:'Bearer '+key.token,Accept:'application/json, text/event-stream','MCP-Protocol-Version':version,'Mcp-Method':'tools/call','Mcp-Name':name});
  assert.ok(result&&!result.isError,name);
  return result.structuredContent;
 };
 for(const channel of ['mail','webhook']){
  const args={project,...rule(channel,{kinds:['new_issue']})},preview=await call('spool.alerts.preview',args);
  await call('spool.alerts.create',{...args,previewToken:preview.token});
 }
 await call('spool.followups.update',{project,destination:'mail-v1',channel:'mail'});
 await app.json('/agents/api/policy','PUT',{document:ask});
 await app.json('/api/ingest/web','POST',event('gear',{message:'Broken crank'}),auth);
 // An invalid capture creates independent operator work and one real follow-up.
 const invalid=await app.request('/api/ingest/web','POST',{version:1,eventId:randomUUID()},auth);
 assert.equal(invalid.status,400);await invalid.body?.cancel();
 return auth;
}

async function check(name,run){
 const directory=await mkdtemp(resolve(tmpdir(),'spool-standing-')),state=resolve(directory,'state');
 const inbox=await receiver(resolve(directory,'inbox.sqlite'));
 let app;
 try {
  const restart=async now=>{await app?.close();app=await alertRuntime(inbox,{state,mail:'resend',now});};
  await restart();
  const auth=await configure(app);
  const sql=(query,...args)=>app.db.prepare(query).bind(...args);
  const rows=async(...args)=>(await sql(...args).all()).results;
  const json=(...args)=>app.json(...args),request=(...args)=>app.request(...args);
  const visit=(time=Date.now())=>app.schedule(time);
  const questions=async()=> (await json('/agents/api/approvals')).approvals.filter(q=>q.tool.startsWith('spool.workers.')&&q.state==='pending');
  async function waitFor(count,match=()=>true,time){
   for(let i=0;i<12;i++){
    await visit(time);
    const found=(await questions()).filter(match);
    if(found.length>=count){assert.equal(found.length,count);return found;}
   }
   assert.fail('Expected '+count+' standing requests');
  }
  const original=await waitFor(3);
  assert.deepEqual(original.map(q=>q.tool).sort(),[mail,hook,notice]);
  const ids=original.map(idOf);
  assert.equal(new Set(ids).size,3);
  const same=q=>ids.includes(idOf(q));
  const policy=document=>json('/agents/api/policy','PUT',{document});
  const answer=async({id,revision,summary_sha256},action='reject')=>{
   const {approval}=await json('/agents/api/approvals/'+id+'/'+action,'POST',{revision,summary_sha256});
   assert.equal(approval.state,action==='reject'?'rejected':'executed');
  };
  // A blocked alert can itself create different follow-up work. Count the
  // original three delivery IDs, including attempts the provider refused.
  function boundary(q){
   const id=idOf(q);
   return q.tool===hook?inbox.requests.filter(r=>r.headers['webhook-id']===id).length:
    inbox.mailKeys.filter(key=>key===(q.tool===notice?'follow-up-':'')+id).length;
  }
  async function ended(code,attempts=0,which=original){
   const jobs=await rows(queues);
   for(const q of which){
    const id=idOf(q);
    assert.deepEqual(jobs.find(j=>j.id===id),{id,state:q.tool===hook?'rejected':'blocked',code,attempts},q.tool);
    assert.equal(boundary(q),attempts,q.tool+' had no further provider calls');
    if(q.tool===hook)assert.equal((await sql(`SELECT count(*) n FROM integration_resolutions WHERE namespace='spool.web'
     AND delivery_id=? AND json_extract(outcome,'$.code')=?`,id,code).first()).n,1,'One webhook resolution');
    assert.equal(await sql('SELECT 1 FROM spool_standing_requests WHERE delivery=?',id).first(),null);
   }
  }
  const batch=statements=>app.db.batch(statements.map(statement=>app.db.prepare(statement)));
  // Model the smaller history without changing the door. Even the original
  // target and continuation can disappear after a native link was made.
  async function retire(list){
   for(const q of list){
    await sql('DELETE FROM agent_door_calls WHERE decision_id=?',q.decision_id).run();
    assert.equal(await sql('SELECT 1 FROM agent_door_calls WHERE decision_id=?',q.decision_id).first(),null);
    await sql(`UPDATE agent_door_approvals SET saved=json_remove(saved,'$.args','$.summary.target','$.principal.continuationItemId') WHERE id=?`,q.id).run();
    await sql(`UPDATE agent_door_audit SET row=json_remove(row,'$.resource','$.continuation_item_id') WHERE id=?`,q.decision_id).run();
   }
  }
  // Pre-upgrade data has no native links. Leave the real pending jobs, door
  // records, approval handlers and policy in place. No visits until upgrade.
  const beforeUpgrade=()=>batch(['DELETE FROM spool_standing_requests',"DELETE FROM spool_work_gates WHERE name='standing_messages_v1'"]);
  for(const q of original)assert.equal(boundary(q),0);
  await run({original,auth,inbox,answer,questions,boundary,rows,sql,policy,visit,waitFor,ended,restart,retire,batch,beforeUpgrade,same,json,request});
  console.log('Standing sends — '+name);
 } finally {await app?.close();await inbox.close();await rm(directory,{recursive:true,force:true});}
}

await check('No survives payload and replay retirement, policy changes and restart',async t=>{
 for(const q of t.original)await t.answer(q);
 const kept=await t.rows("SELECT json_type(saved,'$.args') args FROM agent_door_approvals WHERE state='rejected'");
 assert.deepEqual(kept,[{args:null},{args:null},{args:null}],'The shipped door already removes args on No');
 const beforeTick=await t.rows(queues);
 await t.policy(ask);
 for(let i=0;i<6;i++)await t.visit();
 const replacements=(await t.questions()).filter(t.same).length;
 await t.retire(t.original);
 await t.restart(); // The fixture owner explicitly chooses autonomous policy at sign-in.
 for(let i=0;i<5;i++)await t.visit();
 // This first assertion also runs against the previous Worker and schema.
 // It reports only the number of replacement questions and boundary crossings.
 const calls=tool=>t.boundary(t.original.find(q=>q.tool===tool));
 assert.deepEqual({replacements,mail:calls(mail),webhook:calls(hook),followup:calls(notice)},
  {replacements:0,mail:0,webhook:0,followup:0});
 assert.ok(beforeTick.every(j=>j.code==='approval_rejected'&&j.attempts===0),'Closure is immediate');
 await t.ended('approval_rejected');
 await t.json('/api/ingest/web','POST',event('belt',{type:'BeltError',message:'Missing belt'}),t.auth);
 for(let i=0;i<4;i++)await t.visit();
 const others=(await t.rows(queues)).filter(j=>!t.original.some(q=>idOf(q)===j.id));
 assert.equal(others.filter(j=>j.state==='accepted'&&j.attempts===1).length,2,'Both rules still send a new alert');
 assert.equal(t.inbox.requests.length,1);
 assert.ok(others.some(j=>j.state==='accepted'&&t.inbox.mailKeys.includes(j.id)));
 assert.ok(others.some(j=>j.state==='completed'&&j.attempts===1),'A different follow-up may leave');
 await t.ended('approval_rejected');
});

await check('Elapsed deadlines win on the first visit after downtime',async t=>{
 const after=Math.max(...t.original.map(q=>Date.parse(q.expires_at)))+60000;
 await t.retire(t.original);
 await t.restart();
 await t.visit(after);
 await t.ended('approval_expired');
 await t.visit(after+60000);
 await t.ended('approval_expired');
});

// alertRuntime installs with Spool's SQL reader. Repeat via Wrangler's
// migration reader as well, including the interruption before the last write.
const {unstable_splitSqlQuery}=createRequire(import.meta.url)('wrangler');
const migration=unstable_splitSqlQuery(await readFile('migrations/core/0143_standing_messages.sql','utf8'));
await check('Interrupted import recovers shipped No answers before the first dispatch',async t=>{
 await t.beforeUpgrade();
 for(const q of t.original)await t.answer(q);
 assert.ok((await t.rows(queues)).every(j=>j.state==='queued'&&j.code==='approval_pending'));
 // One decision has only the audit continuation. Another Worker stopped
 // after opening its request, before recording the wait on the mail job.
 for(const q of t.original)await t.sql('DELETE FROM agent_door_calls WHERE decision_id=?',q.decision_id).run();
 await t.sql("UPDATE agent_door_approvals SET saved=json_remove(saved,'$.summary.target','$.principal.continuationItemId') WHERE id=?",t.original[0].id).run();
 await t.sql('UPDATE alert_mail_jobs SET code=NULL').run();
 await t.batch(migration.slice(0,-1)); // stop after DDL, before importing
 await t.restart();
 await t.visit();
 await t.ended('approval_rejected');
 await t.batch(migration);
 await t.retire(t.original);
 await t.visit();
 await t.ended('approval_rejected');
});

await check('A replacement opened by an older Worker cannot override the original No',async t=>{
 // Leave the old queue and real door records without native associations.
 // A policy refresh then reproduces the three old replacement requests.
 await t.sql('DELETE FROM spool_standing_requests').run();
 for(const q of t.original)await t.answer(q);
 await t.policy(ask);
 const duplicates=await t.waitFor(3,t.same);
 // Simulate interruption with some links already present. Even an answer
 // arriving before the import finishes must not authorize delivery.
 await t.sql("DELETE FROM spool_work_gates WHERE name='standing_messages_v1'").run();
 const {id,revision,summary_sha256}=duplicates.find(q=>q.tool===mail);
 await t.sql('DELETE FROM spool_standing_requests WHERE approval=?',id).run();
 const {approval}=await t.json('/agents/api/approvals/'+id+'/approve','POST',{revision,summary_sha256});
 assert.equal(approval.state,'refused');
 await t.visit();
 await t.ended('approval_rejected');
 assert.equal((await t.questions()).filter(t.same).length,0,'Stale questions cannot be used on a later resend');
});

await check('A replacement opened after timeout cannot revive the expired attempt',async t=>{
 await t.sql('DELETE FROM spool_standing_requests').run();
 const after=Math.max(...t.original.map(q=>Date.parse(q.expires_at)))+60000;
 await t.restart(after);
 for(const {id,revision,summary_sha256} of t.original){
  const response=await t.request('/agents/api/approvals/'+id+'/approve','POST',{revision,summary_sha256});
  assert.equal(response.status,409);
  const out=await response.json();assert.equal(out.code,'approval_expired');
 }
 assert.equal((await t.rows("SELECT id FROM agent_door_approvals WHERE state='expired'")).length,3);
 await t.policy(ask);
 await t.waitFor(3,t.same,after);
 await t.beforeUpgrade();
 await t.visit(after+60000);
 await t.ended('approval_expired');
 assert.equal((await t.questions()).filter(t.same).length,0);
});

await check('Import after downtime recognizes an elapsed request even after its arguments leave',async t=>{
 await t.beforeUpgrade();
 for(const q of t.original){
  await t.sql('DELETE FROM agent_door_calls WHERE decision_id=?',q.decision_id).run();
  await t.sql("UPDATE agent_door_approvals SET saved=json_remove(saved,'$.args') WHERE id=?",q.id).run();
 }
 await t.restart();
 await t.visit(Math.max(...t.original.map(q=>Date.parse(q.expires_at)))+60000);
 await t.ended('approval_expired');
});

await check('A surviving continuation identifies the attempt, a missing answer stays unknown',async t=>{
 await t.beforeUpgrade();
 const missing=t.original.find(q=>q.tool===mail),known=t.original.filter(q=>q!==missing);
 for(const q of t.original){
  await t.answer(q);
  await t.sql('DELETE FROM agent_door_calls WHERE decision_id=?',q.decision_id).run();
 }
 // Only the admission audit survives for a job interrupted before the wait
 // marker. For the others only the continuation still names the delivery.
 await t.sql('DELETE FROM agent_door_approvals WHERE id=?',missing.id).run();
 await t.sql('UPDATE alert_mail_jobs SET code=NULL WHERE id=?',idOf(missing)).run();
 for(const q of known){
  await t.sql("UPDATE agent_door_approvals SET saved=json_remove(saved,'$.summary.target') WHERE id=?",q.id).run();
  await t.sql("UPDATE agent_door_audit SET row=json_remove(row,'$.resource') WHERE id=?",q.decision_id).run();
 }
 // Old continuations did not carry a next-at suffix.
 await t.sql("UPDATE agent_door_approvals SET saved=json_set(saved,'$.principal.continuationItemId',?) WHERE id=?",idOf(known[0])+':1',known[0].id).run();
 await t.batch(migration);
 await t.restart();
 await t.visit(Date.now()+7200000);
 await t.ended('approval_unavailable',0,[missing]);
 await t.ended('approval_rejected',0,known);
});

await check('Existing live questions migrate once, missing evidence stays unsent',async t=>{
 await t.beforeUpgrade();
 const [lost,...pending]=t.original;
 await t.retire([lost]);
 await t.batch(migration);
 await t.ended('approval_unavailable',0,[lost]);
 assert.equal((await t.rows('SELECT delivery FROM spool_standing_requests')).length,2);
 await t.answer(pending[0]);
 await t.retire(pending);
 await t.restart();
 await t.visit(Date.parse(pending[1].expires_at)+60000);
 await t.ended('approval_rejected',0,[pending[0]]);
 await t.ended('approval_expired',0,[pending[1]]);
 await t.ended('approval_unavailable',0,[lost]);
});

await check('Provider retries ask separately, a deliberate resend can be approved once',async t=>{
 t.inbox.mailStatuses.push(429,429);t.inbox.statuses.push(429);
 for(const q of t.original)await t.answer(q,'approve');
 for(const q of t.original)assert.equal(t.boundary(q),1);
 await t.beforeUpgrade();
 await t.batch(migration);
 assert.deepEqual(await t.rows('SELECT delivery FROM spool_standing_requests'),[],'Earlier provider attempts stay separate');
 const later=Date.now()+600000;
 const retry=await t.waitFor(3,t.same,later);
 for(const q of retry){
  assert.ok(!t.original.some(first=>q.id===first.id));
  assert.equal((await t.sql('SELECT attempt FROM spool_standing_requests WHERE approval=?',q.id).first()).attempt,2);
  await t.answer(q);
 }
 await t.retire(retry);
 for(let i=0;i<4;i++)await t.visit(later);
 await t.ended('approval_rejected',1);
 const history=await t.rows('SELECT id,code FROM alert_history WHERE id IN (SELECT id FROM alert_intents)');
 assert.equal(history.length,2);
 for(const {id,code} of history){
  assert.equal(code,'approval_rejected','The decision is visible even after a signed 429');
  const work=await t.sql("SELECT id,revision FROM follow_up_attention WHERE source='alert' AND source_id=?",id).first();
  assert.equal((await t.json('/api/projects/web/follow-up/'+work.id+'/resend','POST',{revision:work.revision,evidence:'inspected'})).authorized,true);
 }
 const again=await t.waitFor(2,t.same,later);
 for(const q of again){
  assert.ok(!retry.some(old=>q.id===old.id));
  await t.answer(q,'approve');
 }
 await t.visit(later);
 for(const q of t.original)assert.equal(t.boundary(q),q.tool===notice?1:2);
});

await check('A new policy may replace live questions, never a No',async t=>{
 const refused=t.original.find(q=>q.tool===hook);
 await t.answer(refused);
 await t.policy({...ask,rules:ask.rules.map(r=>r.id==='outside'?{...r,wait:'PT2H'}:r)});
 const next=await t.waitFor(2,q=>t.same(q)&&!t.original.some(old=>old.id===q.id));
 // This replacement was requested before the first deadline. It stays
 // answerable through migration when only the first window has elapsed.
 await t.beforeUpgrade();
 await t.visit(Math.max(...t.original.map(q=>Date.parse(q.expires_at)))+60000);
 for(const q of next)await t.answer(q,'approve');
 await t.visit();
 await t.ended('approval_rejected',0,[refused]);
 for(const q of next)assert.equal(t.boundary(q),1);
});

await check('A missing decision or a tombstone is identifiable and cannot authorize work',async t=>{
 const [removed,erased,missing]=t.original;
 await t.sql('DELETE FROM agent_door_approvals WHERE id=?',removed.id).run();
 await t.sql("UPDATE agent_door_approvals SET state='refused',saved=json_object('tombstone',json('{}')) WHERE id=?",erased.id).run();
 await t.retire([missing]);
 await t.restart();
 await t.visit();
 await t.ended('approval_unavailable');
 const {rows}=await t.json('/api/projects/web/alerting/sending');
 assert.ok(rows.length===3&&rows.every(r=>r.unsent===1),'Each configuration reports the unsent message');
});

await check('An approval attempted during Pause stays queued and needs a fresh decision',async t=>{
 await t.json('/agents/api/pause','POST',{paused:true});
 for(const {id,revision,summary_sha256} of t.original){
  const {approval}=await t.json('/agents/api/approvals/'+id+'/approve','POST',{revision,summary_sha256});
  assert.deepEqual([approval.state,approval.code],['refused','agents_paused']);
 }
 const unsent=async()=>{
  for(const q of t.original)assert.equal(t.boundary(q),0);
  assert.ok((await t.rows(queues)).every(j=>j.state==='queued'&&j.attempts===0));
 };
 await unsent();
 await t.beforeUpgrade();await t.batch(migration);
 await t.visit();
 await unsent();
 await t.json('/agents/api/pause','POST',{paused:false});
 await t.policy(ask);
 const next=await t.waitFor(3,t.same);
 await unsent();
 for(const q of next)await t.answer(q,'approve');
 for(const q of t.original)assert.equal(t.boundary(q),1);
});

await check('Approval of the rule only supersedes live questions and keeps working during Pause',async t=>{
 const refused=t.original.find(q=>q.tool===hook);
 await t.answer(refused);
 const path='/api/projects/web/alerting/sending';
 const html=await (await t.request('/agents')).text(),{rows}=await t.json(path);
 for(const {id,kind} of rows){
  const form=html.split('data-sending="'+kind+':'+id+'"')[1]?.split('data-sending=')[0]??'';
  const revision=Number(form.match(/name="revision" value="(\d+)"/)?.[1]);
  const summary_sha256=form.match(/name="summary_sha256" value="([^"]+)"/)?.[1];
  assert.ok(revision&&summary_sha256,kind+' can be approved as a whole');
  await t.json(path+'/'+kind+'/'+id,'POST',{revision,summary_sha256});
 }
 assert.equal((await t.questions()).length,0);
 await t.json('/agents/api/pause','POST',{paused:true});
 assert.deepEqual(await t.rows('SELECT delivery FROM spool_standing_requests'),[]);
 // The previous edition marked questions answered by a rule yes as expired.
 await t.beforeUpgrade();await t.batch(migration);
 for(let i=0;i<6;i++)await t.visit();
 await t.ended('approval_rejected',0,[refused]);
 for(const q of t.original.filter(q=>q!==refused))assert.equal(t.boundary(q),1,q.tool);
 const work=await t.sql("SELECT id,revision FROM follow_up_attention WHERE source='alert' AND source_id=?",idOf(refused)).first();
 await t.json('/api/projects/web/follow-up/'+work.id+'/resend','POST',{revision:work.revision,evidence:'inspected'});
 await t.beforeUpgrade();
 await t.batch(migration);
 for(let i=0;i<5;i++)await t.visit();
 assert.equal(t.boundary(refused),1,'An explicit resend after No is new work');
});

await check('Project erasure removes pending links, private archives exclude them',async t=>{
 assert.equal((await t.rows('SELECT delivery FROM spool_standing_requests')).length,3);
 const archive=await archiveProjection(await t.request('/api/archive'));
 assert.equal(archive.data.spool_standing_requests,undefined);
 const path='/api/projects/web/erasure',{planHash}=await t.json(path);
 await followErasure(t.json,await t.json(path,'POST',{confirm:'web',planHash}));
 assert.deepEqual(await t.rows('SELECT delivery FROM spool_standing_requests'),[]);
 await t.visit();
 for(const q of t.original)assert.equal(t.boundary(q),0);
});
