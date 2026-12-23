// [ALERT-002] The only double is Oncall's documented answer to an event (just-every/run-oncall, docs/incidents.md).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {alertRuntime,rule,testAndReview} from './alerts/runtime.mjs';
import {sentry} from './alerts-metric.mjs';
import {archiveProjection} from './archive.mjs';

const address='https://oncall.example.com/api/ingress/spool-web';
/** Keeps Oncall's own rules: one event per identity, one open alert per key and generation, a digest for the key. */
export async function oncallReceiver(){
 const seen=new Map(),events=[],alerts=new Map();let behavior='up',digest;
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const part of req)chunks.push(part);const text=Buffer.concat(chunks).toString();
  const answer=(status,body={})=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))};
  if(behavior!=='up')return typeof behavior==='number'?answer(behavior):req.socket.destroy();
  if(req.url!=='/api/ingress/spool-web')return answer(404);
  if(createHash('sha256').update((req.headers.authorization??'').replace(/^Bearer /,'')).digest('hex')!==digest)return answer(401);
  const e=JSON.parse(text);
  assert.deepEqual(Object.keys(e).sort(),['environment','eventId','evidence','generation','intent','key','observedAt','service','severity','source','title']);
  assert.ok(e.title.length<=300);assert.ok(e.evidence===''||e.evidence.startsWith('https://'));
  const prior=seen.get(e.eventId);if(prior&&prior.text!==text)return answer(409);
  if(prior)return answer(200,{...prior.receipt,duplicate:true});
  const receipt={id:crypto.randomUUID(),eventId:e.eventId,service:e.service,observedAt:e.observedAt,acceptedAt:new Date().toISOString(),duplicate:false};
  seen.set(e.eventId,{text,receipt});events.push(e);
  const id=e.key+' '+e.generation;if(e.intent==='recover'){if(alerts.has(id))alerts.get(id).open=false;}else if(!alerts.has(id))alerts.set(id,{open:true,title:e.title,severity:e.severity});
  answer(201,receipt);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {url:`http://127.0.0.1:${server.address().port}`,events,alerts,set behavior(value){behavior=value},register(value){digest=value},
  pages:()=>[...alerts.values()].filter(alert=>alert.severity==='critical'),
  async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}};
}
export async function oncallFlow(receiver){
 const edge=await oncallReceiver(),app=await alertRuntime(receiver,{configure:false,oncall:edge.url,captureMail:true}),project='/api/projects/web',base=project+'/alerting';
 try{
  const created=await app.json('/api/projects','POST',{id:'web',name:'Harbor checkout'});
  for(const [name,build] of [['r1','b1'],['r2','b2']])await app.json(project+'/releases','POST',{name,build});
  const connect=extra=>({kind:'oncall',label:'On call',endpoint:address,service:'shop',environment:'production',...extra});
  // One capture of an error by one person. Each function name is its own error.
  const hit=async(error,person,release='r1')=>{
   const id=crypto.randomUUID().replaceAll('-',''),answer=await sentry(app,created,[['event',{event_id:id,timestamp:Date.now()/1000,platform:'javascript',environment:'production',release,dist:release.replace('r','b'),user:{id:person},exception:{values:[{type:'Error',value:`${error} failed`,stacktrace:{frames:[{filename:`https://shop.example.com/${error}.js`,function:error,lineno:9,colno:4,in_app:true}]}}]}}]]);
   assert.ok(answer.ok,await answer.text());return app.db.prepare("SELECT issue FROM events WHERE project='web' AND id=?").bind(id).first();
  };
  const run=(ahead=0)=>app.schedule(Date.now()+ahead);
  const due=()=>app.db.prepare("UPDATE integration_deliveries SET next_at=0 WHERE state='queued'").run();
  const change=async(issue,state)=>{const row=(await app.json(project+'/issues')).find(row=>row.id===issue)??await app.json(`${project}/issues/${issue}`);return app.json(`${project}/issues/${issue}`,'PATCH',{state,revision:row.revision});};
  const mails=async()=>(await app.db.prepare("SELECT body,state FROM alert_scheduled_mail WHERE kind='oncall' ORDER BY created").all()).results;

  // Saving: only a real public Oncall address, and a key that is made here is shown once, as its fingerprint.
  for(const endpoint of ['http://oncall.example.com/api/ingress/spool-web','https://127.0.0.1/api/ingress/spool-web','https://oncall.example.com/api/ingress/','https://oncall.example.com/hook',address+'?key=1'])
   assert.equal((await app.request(base+'/destinations','POST',connect({endpoint,generateKey:true}))).status,400,endpoint);
  assert.equal((await app.request(base+'/destinations','POST',connect({key:'short'}))).status,400);
  let saved=await app.json(base+'/destinations','POST',connect({generateKey:true}));
  assert.match(saved.keySha256,/^[a-f0-9]{64}$/);edge.register(saved.keySha256);
  const {key}=JSON.parse((await app.db.prepare('SELECT bot_token FROM slack_destinations WHERE id=?').bind(saved.id).first()).bot_token);
  assert.equal(createHash('sha256').update(key).digest('hex'),saved.keySha256);assert.equal(JSON.stringify(saved).includes(key),false);
  assert.equal((await app.request(project+'/follow-up/alternate','PUT',{destination:saved.id,channel:'webhook'})).status,400,'reminders never page');

  // The test press says TEST, pages nobody and closes itself.
  await testAndReview(app.json,base,saved.id);
  assert.deepEqual(edge.events.map(e=>[e.intent,e.severity,e.key]),[['trigger','info','spool-test'],['recover','info','spool-test']]);
  assert.match(edge.events[0].title,/^TEST from .*Nothing is wrong/);assert.equal(edge.pages().length,0);

  // The first proposal: new and returning errors, once they hit three people.
  const paging=extra=>rule('webhook',{name:'Wake on call',destination:saved.id,kinds:['new_issue','regression','reactivation'],config:{metric:'count',filters:{},tagKeys:[],minUsers:3},...extra});
  const refused=await app.json(base+'/rules/preview','POST',paging());assert.equal(refused.token,null);assert.match(refused.refusal,/no user key/,'waiting for people needs events that name them');
  // An error that had already hit this many people is no news to a rule saved later.
  for(const person of ['person-1','person-2','person-3'])await hit('stock',person);
  const {id:ruleId}=await app.json(base+'/rules','POST',paging());
  assert.equal(JSON.parse((await app.db.prepare('SELECT config FROM alert_rule_configs WHERE rule_id=?').bind(ruleId).first()).config).minUsers,3);
  const first=await hit('payment','person-1');await hit('payment','person-1');await hit('payment','person-2');await run();
  assert.equal(edge.pages().length,0,'two people wake nobody');
  await hit('payment','person-3');await run();
  assert.equal(edge.pages().length,1,'three people wake the person on call');
  const page=edge.events.at(-1);
  assert.match(page.title,/^New error in Harbor checkout · 3 people: .*payment failed/);assert.equal(page.severity,'critical');
  assert.equal(page.evidence,'https://spool.example.com/projects/web/issues/'+first.issue);assert.equal(page.service,'shop');
  // More of the same, and a second rule for the same error, is still that one page.
  await app.json(base+'/rules','POST',paging({name:'Every new error',config:undefined,kinds:['new_issue','regression']}));
  for(const person of ['person-4','person-5'])await hit('payment',person);
  await run();await run(60000);assert.equal(edge.pages().length,1);
  assert.equal((await app.json(base+'/deliveries')).find(row=>row.oncall)?.state,'accepted');

  // Resolving it settles the alert there; coming back is a new page.
  await change(first.issue,'resolved');await run();
  assert.deepEqual([...edge.alerts.values()].filter(alert=>alert.open).length,0,'the alert is settled');
  const settled=edge.events.length;await run();assert.equal(edge.events.length,settled,'it is settled once');
  for(const person of ['person-1','person-2','person-3'])await hit('payment',person,'r2');
  await run();assert.equal(edge.pages().length,2);assert.match(edge.pages()[1].title,/^Error is back in Harbor checkout/);
  await change(first.issue,'resolved');await run();

  // Oncall is down: the page is offered again until it is taken, and the owner hears within minutes, once.
  edge.behavior='down';const outage=await hit('basket','person-1');await run();
  assert.equal(edge.pages().length,2);let delivery=(await app.json(base+'/deliveries')).find(row=>row.code==='oncall_unreachable'||row.state==='queued');assert.ok(delivery,'the page waits');
  assert.equal((await mails()).length,0,'a first miss is not mailed');
  await app.db.prepare('UPDATE integration_attempts SET started_at=started_at-61000 WHERE delivery_id=?').bind(delivery.id).run();
  await due();await run();edge.behavior=503;await due();await run();
  assert.equal((await mails()).length,1,'the owner is told once');assert.match((await mails())[0].body,/basket failed[\s\S]*keeps offering/);
  edge.behavior='up';await due();await run();
  assert.equal(edge.pages().length,3,'the waiting page is taken when Oncall is back');assert.equal((await mails()).length,1);
  // An error closed while Oncall is down settles once it is back.
  edge.behavior='down';await change(outage.issue,'resolved');await run();edge.behavior='up';await run();
  assert.equal([...edge.alerts.values()].filter(alert=>alert.open).length,0);
  // An error closed before Oncall ever took it pages nobody afterwards.
  edge.behavior='down';const brief=await hit('address','person-1');await run();await change(brief.issue,'resolved');await run();edge.behavior='up';await due();await run();await run();
  assert.equal(edge.pages().length,3,'a closed error is not paged late');

  // A key Oncall no longer knows ends the attempts to be told about, and a new key keeps the rules.
  const rulesBefore=(await app.json(base+'/rules')).map(row=>row.enabled);
  const rotated=await app.json(base+'/destinations/'+saved.id,'PUT',connect({generateKey:true}));assert.equal(rotated.id,saved.id);assert.notEqual(rotated.keySha256,saved.keySha256);
  assert.deepEqual((await app.json(base+'/rules')).map(row=>row.enabled),rulesBefore);
  const minute=()=>app.db.prepare('UPDATE alert_destination_tests SET tested_at=tested_at-61000').run();
  await minute();assert.equal((await app.json(base+'/destinations/'+saved.id+'/test','POST',{})).state,'failing');
  assert.match((await app.json(base+'/destinations')).rows[0].test.detail,/refused the key/);
  await minute();edge.register(rotated.keySha256);await testAndReview(app.json,base,saved.id);

  // No reading of any kind returns a key.
  const next=JSON.parse((await app.db.prepare('SELECT bot_token FROM slack_destinations WHERE id=?').bind(saved.id).first()).bot_token).key;
  const snapshot=await archiveProjection(await app.request('/api/archive'));assert.equal(snapshot.data.slack_destinations,undefined);
  const audit=JSON.stringify((await app.db.prepare('SELECT * FROM audit_log').all().catch(()=>({results:[]}))).results);
  const reads=[snapshot.text,audit,...(await Promise.all(['/destinations','/deliveries','/rules'].map(async path=>JSON.stringify(await app.json(base+path)))))];
  for(const secret of [key,next])assert.ok(reads.every(text=>!text.includes(secret)),'the key is in no reading');
  // Taking the connection away stops its rules.
  await app.json(base+'/destinations/'+saved.id,'DELETE');const last=edge.events.length;await hit('search','person-1');await run();assert.equal(edge.events.length,last);
  assert.equal((await app.json(base+'/destinations')).rows.length,0);
  console.log('[ALERT-002] Oncall: safe address and key, TEST that pages nobody, people threshold, one page per open error, settle, return, outage with one owner mail, withdrawn page, key rotation and removal passed (recorded edge double only)');
 }finally{await app.close();await edge.close()}
}
