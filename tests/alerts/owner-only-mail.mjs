import assert from 'node:assert/strict';
import {alertRuntime,event,rule,testAndReview} from './runtime.mjs';
import {testOwner} from '../auth.mjs';

// MAIL_RECIPIENTS=owner: real Worker, D1 and Base owner relay sender; only the relay's network edge is the fixture receiver,
// which records every recipient that would have left the Worker.
export async function ownerOnlyMail(inbox) {
 const base='/api/projects/web/alerting',other=['other-owner','example.com'].join('@');
 const app=await alertRuntime(inbox,{mail:'rer',configure:false,extraBindings:{MAIL_RECIPIENTS:'owner'}});
 const recipients=()=>inbox.relayRequests.map(({body})=>body.to);let archive;
 try {
  const project=await app.json('/api/projects','POST',{id:'web',name:'Web app'});await app.json('/api/projects/web/releases','POST',{name:'r1',build:'b1'});
  const mine=await app.json(base+'/destinations','POST',{label:'Owner mailbox',recipient:testOwner});
  const theirs=await app.json(base+'/destinations','POST',{label:'Someone else',recipient:other});
  inbox.relayRequests.length=0;
  await testAndReview(app.json,base,mine.id);
  assert.deepEqual(recipients(),[testOwner],'one test alert reached the owner address only');
  const refused=await app.json(base+'/destinations/'+theirs.id+'/test','POST',{});
  assert.equal(refused.state,'failing','a test to another address fails');
  assert.equal(inbox.relayRequests.length,1,'the other address never reached the relay');
  assert.equal((await app.request(base+'/rules','POST',rule('mail',{destination:theirs.id}))).status,400,'a rule cannot use an address that never passed a test');
  await app.json(base+'/rules','POST',rule('mail',{destination:mine.id}));
  await app.json('/api/ingest/web','POST',event('owner-only'),{Authorization:`Bearer ${project.ingestKey}`});
  await app.schedule(Date.now());
  const delivery=(await app.json(base+'/deliveries')).find(row=>row.channel==='mail');
  assert.equal(delivery?.state,'accepted');
  assert.ok(recipients().every(to=>to===testOwner),'every message that reached the relay was addressed to the owner alone');
  archive=await refusedErrorsMail(app,inbox,{base,destination:mine.id,auth:{Authorization:`Bearer ${project.ingestKey}`}});
  assert.ok(recipients().every(to=>to===testOwner));
  // With no mail provider set the same owner destination sends nothing.
  const sent=inbox.relayRequests.length;
  await app.db.prepare('DELETE FROM alert_destination_tests').run();
  const off=await app.request(base+'/destinations/'+mine.id+'/test','POST',{},{'x-fixture-unconfigured':'mail'});
  assert.ok(!off.ok||(await off.json()).state==='failing','mail off: the test does not pass');
  assert.equal(inbox.relayRequests.length,sent,'mail off: nothing reached the relay');
  await ownerSignInMail(app,inbox);
 } finally {await app.close()}
 const restored=await alertRuntime(inbox,{mail:'rer',configure:false,extraBindings:{MAIL_RECIPIENTS:'owner'}});
 try {
  const answer=await restored.request('/api/restore','POST',archive,{'X-Confirm-Restore':'yes'});assert.equal(answer.status,200,await answer.text());
  assert.equal((await restored.json(base+'/controls')).digests.filter(row=>row.kind==='refused'&&row.historical===1).length,1,'a restored notice is history');
 } finally {await restored.close()}
}

// A flood past the minute limit: the owner is told once that day, with the count, and the spike mail names what was refused
// beside what was accepted. A project that fills up is told of once, and again only after it emptied.
async function refusedErrorsMail(app,inbox,{base,destination,auth}) {
 const minute=60000,mails=subject=>inbox.relayRequests.map(({body})=>body).filter(mail=>mail.subject.includes(subject));
 const spike=await app.json(base+'/rules','POST',rule('mail',{destination,name:'Flood',kinds:['spike'],threshold:50}));
 let refused=0;for(let n=0;refused<3&&n<600;n++){const {status}=await app.request('/api/ingest/web','POST',event('flood-'+n),auth);assert.ok([201,429].includes(status));if(status===429)refused++;}
 const {window}=await app.db.prepare("SELECT window FROM outcomes WHERE project='web' AND reason='rate_limited' ORDER BY window LIMIT 1").first(),counted=async()=>(await app.db.prepare("SELECT SUM(count) n FROM outcomes WHERE project='web' AND reason='rate_limited' AND window=?").bind(window).first()).n;
 assert.ok(await counted()>=3,'the flood was refused');
 await app.db.prepare('UPDATE alert_cursors SET next_start=? WHERE rule_id=?').bind(window,spike.id).run();
 const total=await counted();
 for(const later of [1,1,2,3])await app.schedule(window+later*minute);
 const told=mails('Spool refused errors in Web app');assert.equal(told.length,1,'one mail a day, not one an error');
 assert.match(told[0].text,new RegExp(`^${total} came faster than the 120 a minute`,'m'));assert.match(told[0].text,/^Of the errors it kept in these minutes, this one came most often: \S.* \([A-Z0-9_-]+-[0-9A-Z]+\)$/m);assert.match(told[0].text,/\/projects\/web\/capture$/);
 const onFire=mails('many errors in a short time');assert.equal(onFire.length,1);assert.match(onFire[0].text,/Accepted occurrences: \d+;/);assert.ok(onFire[0].text.includes(`Refused in the same window: ${total} errors`));
 const fill=n=>app.db.prepare("UPDATE spool_capacity_counts SET n=? WHERE project='web' AND kind='events'").bind(n).run(),kept=await app.db.prepare("SELECT n FROM spool_capacity_counts WHERE project='web' AND kind='events'").first('n');
 let at=window+4*minute;const filled=async n=>{await fill(n);await app.schedule(at+=minute);await app.schedule(at+=minute);return mails('per cent full for Web app').length};
 assert.equal(await filled(7999),0);assert.equal(await filled(8000),1);assert.equal(await filled(9900),1);assert.equal(await filled(5999),1);assert.equal(await filled(8100),2);
 await fill(kept);
 assert.deepEqual((await app.json(base+'/controls')).digests.map(row=>row.kind).sort(),['nearly_full','nearly_full','refused']);
 // A saved archive carries the notices and the spike's refused count as history.
 const archive=await (await app.request('/api/archive')).text();
 assert.ok(archive.includes('nearly_full')&&archive.includes(`\\"refused\\":${total}`));
 await app.json(base+'/rules/'+spike.id,'PUT',rule('mail',{destination,name:'Flood',kinds:['spike'],threshold:50,enabled:false,revision:spike.revision}));
 return archive;
}

// The owner's way in through the public sign-in door: the owner's address gets a single-use link that signs in; a member's,
// an inactive operator's or a stranger's address gets no mail and the owner's answer, so the door reveals no account.
async function ownerSignInMail(app,inbox) {
 const member=['member','spool.test'].join('@'),inactive=['former','spool.test'].join('@'),stranger=['stranger','example.com'].join('@');
 for(const [id,email,status] of [['member-1',member,'active'],['member-2',inactive,'inactive']])
  await app.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,?,'Member','member',?,1,?)").bind(id,email,status,Date.now()).run();
 let ip=60;
 const ask=async(email,form)=>{const asked=inbox.relayRequests.length,response=await app.request('/auth/magic-link','POST',form?new URLSearchParams({email,returnTo:'/'}).toString():{email,returnTo:'/'},{Cookie:'','CF-Connecting-IP':'192.0.2.'+ip++,...(form?{'content-type':'application/x-www-form-urlencoded',accept:'text/html'}:{})});
  const answer={status:response.status,location:response.headers.get('location'),body:await response.text()};
  // The answer goes out before the mail.
  if(email===testOwner)for(let i=0;i<100&&inbox.relayRequests.length===asked;i++)await new Promise(done=>setTimeout(done,20));
  return answer};
 const before=inbox.relayRequests.length;
 const owner=await ask(testOwner,true);
 const mail=inbox.relayRequests[before]?.body;
 assert.equal(mail?.to,testOwner,'the owner sign-in link went to the owner alone');
 const token=mail.text.match(/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/)?.[1];assert.ok(token);
 const confirm=()=>app.request('/auth/confirm','POST',{token},{Cookie:''});
 const confirmed=await confirm();assert.equal(confirmed.status,303);
 const session=confirmed.headers.get('set-cookie').split(';')[0];
 assert.equal((await app.request('/api/projects','GET',undefined,{Cookie:session})).status,200,'the mailed link signs the owner in');
 assert.equal((await confirm()).status,400,'the link is single-use');
 const ownerJson=await ask(testOwner,false);
 for(const email of [member,inactive,stranger]) {
  assert.deepEqual(await ask(email,true),owner,'the form answers '+email+' exactly as it answers the owner');
  assert.deepEqual(await ask(email,false),ownerJson,'the JSON door answers '+email+' exactly as it answers the owner');
 }
 assert.deepEqual(inbox.relayRequests.slice(before).map(({body})=>body.to),[testOwner,testOwner],'sign-in mail reached the relay for the owner alone');
 // A slow relay takes the mail and never answers within the transport limit: the send is uncertain, not refused. The
 // page gives the owner's usual answer, and the link in the late mail still signs in, once.
 inbox.mailStatuses.push('hang');
 assert.deepEqual(await ask(testOwner,true),owner,'a timed-out send answers as a sent link');
 const late=inbox.relayRequests.at(-1)?.body.text.match(/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/)?.[1];
 assert.ok(late&&late!==token,'the late mail carries a fresh link');
 const lateConfirm=()=>app.request('/auth/confirm','POST',{token:late},{Cookie:''});
 assert.equal((await lateConfirm()).status,303,'the late link signs in');
 assert.equal((await lateConfirm()).status,400,'the late link is single-use');
 // The owner keeps OWNER_EMAIL while only it is mailed, so moving the address can never end their email sign-in.
 const moved=await app.request('/auth/email','POST',{email:stranger},{Cookie:session});
 assert.equal(moved.status,409);assert.equal((await moved.json()).error,'owner_email_pinned');
}
