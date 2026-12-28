// Focused HTTP journey on the emitted Worker. The existing repository double stays on loopback.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFile} from 'node:child_process';
import {tmpdir} from 'node:os';
import {promisify} from 'node:util';
import {freePort} from '../admission-runtime.mjs';
import {signIn} from '../auth.mjs';
import {api} from '../runtimes/harness.mjs';
import {startTestWorker} from '../worker.mjs';
import {githubDouble} from './github-double.mjs';
import {shopFixture} from './fixture.mjs';
import {client,event} from './reproduce.mjs';

const old='3.8.0',fixed='3.9.0',canary='3.10.0-rc.1',repository='just-every/run-spool';
const fixture=await shopFixture(),github=await githubDouble({repository});
const uuid=n=>n.toString(16).padStart(32,'0');
let worker;
try {
 worker=await startTestWorker(await freePort(),{GITHUB_CONNECTION:github.connection});
 const {json}=api(worker.origin,await signIn(worker.origin));
 async function rollout(id,sixth){
  const project=await json('/api/projects','POST',{id,name:id});
  const p='/api/projects/'+id,dsn=new URL(project.dsn);
  assert.equal(dsn.origin,worker.origin);
  const headers={Authorization:'Bearer '+project.ingestKey,Cookie:''};
  const register=(name,manifest)=>json(p+'/releases','POST',{name,build:'web',manifest});
  const artifact=(release,map)=>json(p+'/artifacts','POST',{release,build:'web',debugId:'cart-map',map});
  const send=(name,n,user=n,environment='production',type=fixture.type)=>json('/api/ingest/'+id,'POST',event(fixture,'event-'+n,{name,build:'web'},{client:client(user),environment,type}),headers);
  const report=(release,n,environment='production',flow='checkout')=>json('/api/ingest/'+id+'/exposure','POST',{version:1,release,build:'web',environment,client:client(n),flows:[flow],capture:true},headers);
  const sentry=async(release,n)=>{
   const frame=fixture.frames[0];
   const item={event_id:uuid(n),release,dist:'web',environment:'production',platform:'javascript',
    debug_meta:{images:[{type:'sourcemap',code_file:frame.file,debug_id:frame.debugId}]},
    exception:{values:[{type:fixture.type,value:fixture.message,stacktrace:{frames:[{filename:frame.file,function:frame.function,lineno:frame.line,colno:frame.column+1,in_app:true}]}}]}};
   const result=await fetch(dsn.origin+'/api'+dsn.pathname+'/envelope/?sentry_version=7&sentry_key='+dsn.username,{method:'POST',body:'{}\n{"type":"event"}\n'+JSON.stringify(item)});
   assert.equal(result.status,200);assert.equal((await result.json()).id,uuid(n));
  };
  const order=async order=>{
   const policy={version:1,order,pattern:'*'};
   const {revision}=await json(p+'/release-policy/preview','POST',{policy});
   await json(p+'/release-policy','PUT',{revision,policy});
  };
  await register(old);await artifact(old,fixture.broken);
  if(sixth){
   for(let n=0;n<5;n++)await send(old,n);
   for(const n of [0,1,2,3,4,6,7,8,9,10])await report(old,n);
  }else{
   await order('semver');await sentry(old,1);
  }
  const [issue]=await json(p+'/issues');
  let repair=await json(p+'/repairs','POST',{issue:issue.id,link:'https://example.test/cart/1'});
  const fact=async body=>{repair=await json(p+'/repairs/'+repair.id+'/facts','POST',{revision:repair.revision,...body});};
  const recipe=await json(p+'/reproducers','POST',{event:sixth?'event-0':uuid(1),input:[{}]});
  const ticket=await json(p+'/reproducers/'+recipe.id+'/runs','POST',{});
  assert.equal(new URL(ticket.url).origin,worker.origin);
  const {stdout}=await promisify(execFile)(process.execPath,['scripts/reproduce/runner.mjs',ticket.url],{timeout:20000,env:{PATH:process.env.PATH,TMPDIR:tmpdir(),SPOOL_RUN_TOKEN:ticket.token}});
  assert.match(stdout,/^reproduced:/m);
  const workflow=await json(p+'/fixes','POST',{repository,reproducer:recipe.id,run:ticket.run,flow:'checkout'});
  const act=(action,w)=>json(p+'/fixes/'+workflow.id+'/'+action,'POST',{revision:w.revision});
  const opened=await act('approve',workflow);
  const commitSha=github.merge(opened.states.pullRequest.number);
  assert.equal((await act('advance',opened)).states.merged.commit,commitSha);
  await register(canary);await register(fixed);await artifact(fixed,fixture.fixed);
  if(sixth){
   await send(sixth,5);
   await report(fixed,0);await report(fixed,0);
  }
  await register(fixed,{repository:'https://github.com/'+repository,commitSha,deployedAt:new Date().toISOString(),environment:'production'});
  await fact({fact:'deployed',release:fixed});
  await send(fixed,20,20,'production','OtherError');
  await fact({fact:'exercised',note:'Checkout'});
  if(sixth)for(let n=0;n<12;n++)await report(fixed,n);
  const read=async name=>{
   const proof=(await json(p+'/fixes?issue='+issue.id)).workflows[0].exposure;
   const observation=(await json(p+'/repairs?issue='+issue.id)).repairs[0].observation;
   const packet=await json(p+'/issues/'+issue.id+'/packet');
   assert.equal(packet.verification.state,observation.verdict);
   const {instrumentation:i,recurrence,traffic,chanceOfNoFailureIfUnfixed:chance}=proof.denominators;
   console.log(id,name,proof.verdict,i.baselineFailed+'/'+i.baselineExposed,i.withCapture,chance,traffic.sessionReportsOnFixedRelease,recurrence.sample.map(e=>e.release),observation.verdict,proof.reasons.map(r=>r.code));
   return {proof,observation};
  };
  return {read,report,send,sentry,order,p,issue};
 }

 for(const [id,sixth] of [['different',canary],['matched',old],['early',fixed]])await test('sixth error on '+sixth,async()=>{
  const {read,report,send,p,issue}=await rollout(id,sixth);
  const start=await read('start');
  await send(fixed,21,5,'staging');await report(old,5,'staging');
  const staging=await read('controls');
  await report(old,5,'production','search');
  const search=await read('another-flow');
  await report(old,5);
  const late=await read('late');
  await report(old,5);await send(old,22,5);
  const repeat=await read('repeat');
  if(sixth===old){
   // An older session can arrive after checkout without undoing that attempt.
   for(let n=0;n<12;n++)await report(old,n,'production','search');
   const returned=(await read('all-older')).proof;
   const d=returned.denominators;
   assert.equal(returned.verdict,'reached');
   assert.equal(returned.currentUse,'unknown');
   assert.deepEqual(d.rollout,start.proof.denominators.rollout);
   assert.deepEqual([d.rollout.onFixedRelease,d.rollout.usersSinceDeploy],[12,12]);
   assert.deepEqual(d.latestSessions.all,{fixedOrLater:0,older:12,tied:0,noReport:0});
   assert.deepEqual(d.latestSessions.affected,{fixedOrLater:0,older:6,tied:0,noReport:0});
   assert.deepEqual(d.instrumentation,repeat.proof.denominators.instrumentation);
   await report(fixed,0,'production','search');
   const resumed=(await read('one-fixed-again')).proof.denominators;
   assert.deepEqual(resumed.latestSessions.affectedWithCapture,{fixedOrLater:1,older:5,tied:0,noReport:0});
   assert.equal(resumed.instrumentation.lastCapturedReport,d.instrumentation.lastCapturedReport);
   const {revision}=(await json(p+'/issues/'+issue.id+'/packet')).issue;
   const split=await json(p+'/corrections/preview','POST',{kind:'split',source:issue.id,revision,events:['event-0']});
   await json(p+'/corrections/'+split.id+'/apply','POST',{confirm:true});
   const moved=await read('split');
   assert.equal(moved.proof.verdict,'inconclusive');
   assert.ok(moved.proof.reasons.some(r=>r.code==='grouping_changed'));
  }
  await send(fixed,23,5);
  const recurrence=await read('recurrence');
  const rates=({proof:{denominators:d,verdict}})=>[verdict,d.instrumentation.baselineFailed,d.instrumentation.baselineExposed,d.instrumentation.withCapture,(100*d.chanceOfNoFailureIfUnfixed).toFixed(2)];
  assert.deepEqual(rates(start),['inconclusive',5,10,12,'8.33']);
  assert.deepEqual(staging.proof,start.proof,'staging cannot change the production decision');
  const {latestSessions,...checkout}=search.proof.denominators;
  assert.deepEqual(latestSessions.all,{fixedOrLater:11,older:1,tied:0,noReport:0});
  assert.deepEqual({...search.proof,denominators:{...checkout,latestSessions:start.proof.denominators.latestSessions}},start.proof,
   'another flow changes only the latest sessions');
  assert.equal(start.observation.verdict,sixth===fixed?'recurred':'no_recurrence_after_exercise');
  assert.equal(staging.observation.verdict,'recurred','repair starts at registration across environments');
  assert.deepEqual(rates(late),sixth===old?['reached',6,11,12,'4.09']:['inconclusive',5,11,12,'11.08']);
  assert.deepEqual(rates(repeat),rates(late));
  assert.ok(start.proof.denominators.instrumentation.lastCapturedReport>=start.proof.deployment.at);
  assert.equal(start.proof.denominators.instrumentation.lastCapturedReport,late.proof.denominators.instrumentation.lastCapturedReport);
  const d=repeat.proof.denominators;
  assert.deepEqual([d.instrumentation.baselineFirstReportedSinceDeploy,d.cohort.fixedOrLaterEventsBeforeDeploy,d.olderReleaseEvents.events],[1,Number(sixth===fixed),1]);
  assert.deepEqual([d.traffic.sessionReportsOnFixedRelease,d.traffic.reportsWithUnknownTiming],[12,1]);
  assert.equal(recurrence.proof.verdict,'recurred');
  assert.deepEqual(recurrence.proof.denominators.recurrence.sample.map(e=>e.id),['event-23']);
  assert.equal(recurrence.proof.denominators.recurrence.previouslyAffected,Number(sixth!==fixed));
  if(sixth===fixed){
   await json(p+'/retention','POST',{cutoff:Date.now(),apply:true});
   const expired=await read('expired');
   assert.ok(expired.proof.reasons.some(r=>r.code==='retention_in_window'));
  }
 });

 await test('Sentry capture order and unresolved evidence',async()=>{
  const {read,sentry,order}=await rollout('semantic');
  await sentry('3.8.1',2);const older=await read('older-registered-last');
  await sentry(undefined,3);const missing=await read('missing');
  await sentry(canary,4);await sentry(canary,4);const newer=await read('canary-registered-first');
  await order('first_seen');const changed=await read('edited');
  await sentry(fixed,5);const exact=await read('fixed');
  for(const result of [older,missing,newer,changed,exact]){
   assert.deepEqual(result.proof.denominators.recurrence.sample.map(e=>e.id),result.observation.evidence.recurrence.events.map(e=>e.id));
  }
  assert.equal(older.proof.verdict,'inconclusive');
  assert.ok(missing.proof.reasons.some(r=>r.code==='missing_release'));
  assert.equal(newer.proof.verdict,'recurred');
  assert.deepEqual(newer.proof.denominators.recurrence.sample.map(e=>e.id),[uuid(4)]);
  assert.equal(changed.proof.verdict,'inconclusive');
  assert.ok(changed.proof.reasons.some(r=>r.code==='release_order_unknown'));
  assert.equal(exact.proof.verdict,'recurred');
 });
}finally{
 await Promise.all([worker?.stop(),github.stop()]);
}
