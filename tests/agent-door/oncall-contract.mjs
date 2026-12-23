// [ALERT-002] An agent connects Oncall and adds a paging rule. Real door, native writes and
// scheduled work; only Oncall's network edge is recorded.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {sentry} from '../alerts-metric.mjs';
import {agentRuntime} from './runtime.mjs';
import {autonomousPolicy,heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';

export async function oncallContract(){
 const wire=[],bearers=new Set(),project='oncall-shop';
 const app=await agentRuntime({},async request=>{
  assert.equal(request.url,'https://oncall.harbor.example/api/ingress/spool-shop');
  const event=await request.json();bearers.add(request.headers.get('authorization').replace(/^Bearer /,''));wire.push(event);
  return Response.json({id:randomUUID(),eventId:event.eventId,service:event.service,observedAt:event.observedAt,acceptedAt:new Date().toISOString(),duplicate:false},{status:201});
 });
 const seen=[],code=answer=>answer?._meta?.['com.runeditrun/error']?.code;
 const done=answer=>{assert.ok(answer&&!answer.isError&&answer.structuredContent,code(answer)??JSON.stringify(answer).slice(0,400));return answer.structuredContent;};
 const call=async(tool,args)=>{const answer=await app.call(tool,args);seen.push(JSON.stringify(answer));return answer;};
 // The owner reads the approval and says yes; the agent repeats the same call.
 const approved=async(tool,args)=>{
  const input={...args,idempotency_key:randomUUID()},held=await call(tool,input),pending=held.isError?held._meta['com.runeditrun/error'].approval:null;assert.ok(pending,`${tool} waits for the owner: ${JSON.stringify(held).slice(0,400)}`);
  const {approval}=await app.json('/agents/api/approvals/'+pending.id);seen.push(JSON.stringify(approval));
  await app.json('/agents/api/approvals/'+pending.id+'/approve','POST',{revision:approval.revision,summary_sha256:approval.summary_sha256});
  return {result:done(await call(tool,input)),approval};
 };
 try{
  const shop=await app.json('/api/projects','POST',{id:project,name:'Harbor checkout'});await app.json(`/api/projects/${project}/releases`,'POST',{name:'r1',build:'b1'});
  const edge={request:(path,method,body)=>fetch(app.origin+path,{method,headers:{'content-type':'text/plain'},body})};
  const hit=async(error,person)=>{const r=await sentry(edge,shop,[['event',{event_id:randomUUID().replaceAll('-',''),timestamp:Date.now()/1000,platform:'javascript',environment:'production',release:'r1',dist:'b1',user:{id:person},exception:{values:[{type:'Error',value:error,stacktrace:{frames:[{filename:`https://shop.example.com/${error.length}.js`,function:'show',lineno:9,colno:4,in_app:true}]}}]}}]]);assert.ok(r.ok,await r.text());};
  // One event that names a person, so a rule can count people.
  await hit('Old banner missing','person-1');
  await app.adopt(heldPolicy());
  const connection={project,label:'On call',endpoint:'https://oncall.harbor.example/api/ingress/spool-shop',service:'shop',environment:'production'};
  const saved=await approved('spool.alerts.connect_oncall',connection),destination=saved.result.id;
  assert.match(JSON.stringify(saved.approval.summary),/oncall\.harbor\.example/,'The owner sees where pages will go');
  assert.match(saved.result.keySha256,/^[0-9a-f]{64}$/,'The agent gets the digest to register in Oncall');assert.equal(wire.length,0,'Saving sends nothing');

  const rule={project,name:'Errors that hit several people',enabled:true,channel:'webhook',destination,kinds:['new_issue','regression','reactivation'],windowMs:300000,threshold:2,conditions:{minUsers:3}};
  const tested=(await approved('spool.alerts.test',{project,id:destination})).result;
  assert.ok(wire.length&&wire.every(event=>/^TEST/.test(event.title)&&event.severity==='info'),'A test is clearly a test and pages nobody');
  await approved('spool.alerts.review_test',{project,id:destination,testId:tested.id});

  const preview=done(await call('spool.alerts.preview',{...rule,idempotency_key:randomUUID()}));
  const created=(await approved('spool.alerts.create',{...rule,previewToken:preview.token})).result;
  const read=done(await call('spool.alerts.read',{project}));
  assert.deepEqual(read.items.filter(row=>row.id===created.id).map(row=>[Boolean(row.enabled),row.destination]),[[true,destination]]);
  done(await call('spool.alerts.destinations',{project}));

  // The owner's yes to the rule covers its pages: nobody has to approve one at night.
  const custody=()=>app.DB.prepare("SELECT id,principal FROM spool_agent_custody WHERE kind='alert' AND project=?").bind(project).first();
  const pages=()=>wire.filter(event=>event.intent==='trigger'&&event.severity==='critical');
  const several=async error=>{for(const person of ['person-1','person-2','person-3'])await hit(error,person);};
  assert.equal(JSON.parse((await custody()).principal).yes.by.length,1,'The rule keeps whose yes it has');await several('Payment failed');await app.schedule(Date.now()+61000);await app.schedule(Date.now()+122000);
  assert.equal(pages().length,1);assert.match(pages()[0].title,/New error in Harbor checkout · 3 people: .*Payment failed/);
  assert.equal((await app.DB.prepare("SELECT COUNT(*) n FROM agent_door_approvals WHERE state='pending'").first()).n,0,'No page waits for an approval');

  // Pausing agents at midnight does not silence the page someone counts on.
  await app.adopt(heldPolicy(),{paused:true});await several('Stock count lost');await app.schedule(Date.now()+126000);await app.schedule(Date.now()+129000);
  assert.equal(pages().length,2,'The page a person approved goes out during a pause');

  // A wider rule that the policy let the agent save alone has nobody's yes: the policy decides its pages, and Pause holds them.
  await app.adopt();const row=read.items.find(row=>row.id===created.id),change={...rule,name:'Errors that hit two people',conditions:{minUsers:2},id:created.id,revision:row.revision};
  const again=done(await call('spool.alerts.preview',{...change,idempotency_key:randomUUID()}));assert.equal(again.quietHours,null);
  done(await call('spool.alerts.update',{...change,previewToken:again.token,idempotency_key:randomUUID()}));
  const held=await custody();assert.equal(held.id,created.id);assert.equal(JSON.parse(held.principal).agent.id,app.context.agentId);
  await app.adopt(autonomousPolicy(),{paused:true});await several('Basket lost');await app.schedule(Date.now()+150000);await app.schedule(Date.now()+180000);
  assert.equal(pages().length,2,'Pause holds the page');
  await app.adopt();await app.schedule(Date.now()+240000);assert.equal(pages().length,3,'It goes out once the agent may act again');

  const [key]=bearers;assert.equal(bearers.size,1);assert.equal(createHash('sha256').update(key).digest('hex'),saved.result.keySha256);
  for(const text of seen)assert.ok(!text.includes(key),'No answer or approval holds the key');
  for(const table of ['agent_door_calls','agent_door_approvals','agent_door_audit','agent_door_events','spool_agent_operations','spool_agent_custody','audit','audit_context'])
   assert.ok(!JSON.stringify((await app.DB.prepare(`SELECT * FROM ${table}`).all()).results).includes(key),`${table} holds no key`);
  console.log('[ALERT-002] Agent connects, tests, reviews and creates a paging rule, each with the owner\'s yes; the key reaches Oncall alone');
 }finally{await app.stop();}
}
