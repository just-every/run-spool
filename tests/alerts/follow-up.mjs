import assert from 'node:assert/strict';

// ALERT-004 an interrupted send, an expired lease and a lost provider response
// each leave one durable follow-up and never a duplicate (alert portion).
export async function alertFollowUp(app,inbox,delivery){
 const path='/api/projects/web/follow-up';
 let data=await app.json(path),row=data.rows.find(r=>r.source_id===delivery.id);
 assert.ok(row&&row.state==='uncertain','lost provider response becomes owner work');
 assert.equal(data.alternate.state,'none','an installation starts with no alternate');
 const facts=async()=>(await app.db.prepare("SELECT COUNT(*) n FROM spool_audit_events WHERE action='automation.follow_up'").first()).n;
 const before=await facts();await app.schedule(Date.now()+7000);assert.equal(await facts(),before,'repeated evaluation creates no duplicate follow-up fact');
 // Until the project names an alternate, the installation owner is told, and the first screen and agents say what to do.
 row=(await app.json(path)).rows.find(r=>r.id===row.id);assert.deepEqual(row.notices.map(n=>[n.destination,n.state]),[['installation-owner','completed']]);
 const waiting=(await app.json('/api/projects')).find(p=>p.id==='web').undelivered,shown=waiting.alerts.find(a=>a.delivery===delivery.id);
 assert.ok(shown.title&&shown.issue&&shown.why&&shown.next&&shown.since===delivery.created,'the first screen names the alert, since when, why and what to do');
 assert.equal((await app.json('/api/projects/web/alerts')).find(a=>a.id===shown.alert).undelivered[0].why,shown.why);
 assert.equal((await app.request(path,'GET',undefined,{Cookie:''})).status,401);
 assert.equal((await app.request(path+'/alternate','PUT',{destination:'webhook-v1',channel:'webhook'},{Origin:'https://foreign.example'})).status,403);
 assert.ok((await app.request(path+'/alternate','PUT',{destination:'other-v1',channel:'mail'})).status>=400,'alternate belongs to the exact project');
 await app.json(path+'/alternate','PUT',{destination:'webhook-v1',channel:'webhook'});
 inbox.statuses.push(503);await app.schedule(Date.now()+8000);
 data=await app.json(path);row=data.rows.find(r=>r.id===row.id);
 const named=()=>row.notices.filter(n=>n.destination==='webhook-v1');
 assert.equal(named().length,1);assert.equal(named()[0].state,'uncertain','failed alternate is visible');
 const sent=inbox.requests.length;await app.schedule(Date.now()+9000);await app.schedule(Date.now()+10000);
 assert.equal(inbox.requests.length,sent,'uncertain alternate never retries or recursively notifies itself');
 assert.equal((await app.json(path)).rows.find(r=>r.id===row.id).notices.length,2);
 const stale=await app.request(`${path}/${row.id}/reconcile`,'POST',{revision:row.revision+1,state:'accepted',evidence:'receiver_confirmed'});
 assert.equal(stale.status,409,'a stale decision cannot claim completion');
 const accepted=await app.json(`${path}/${row.id}/reconcile`,'POST',{revision:row.revision,state:'accepted',evidence:'receiver_confirmed'});
 assert.equal(accepted.replayed,false);assert.equal((await app.json(path)).rows.find(r=>r.id===row.id).state,'completed');
 assert.ok(!(await app.json('/api/projects')).find(p=>p.id==='web').undelivered?.alerts.some(a=>a.delivery===delivery.id),'a settled delivery leaves the first screen');
 await app.json(path+'/alternate','PUT',{destination:null});
 assert.equal(await facts(),before,'owner reconciliation is separate from the one follow-up fact');
}

// The recorded Slack edge qualifies alternate notices, never a real workspace.
export async function slackFollowUp(receiver,edge){
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const {alertRuntime,event,rule,testAndReview}=await import('./runtime.mjs'),{archiveProjection}=await import('../archive.mjs'),{followErasure}=await import('../project-erasure/follow.mjs');
 const state=await mkdtemp(join(tmpdir(),'spool-slack-follow-up-')),path='/api/projects/web/follow-up',base='/api/projects/web/alerting';let app;
 const token='synthetic-spool-'+crypto.randomUUID(),connect=value=>({kind:'slack',label:'Alternate operator',channelId:'synthetic-spool-alternate',token:value});
 const open=(timeout='5000')=>alertRuntime(receiver,{state,configure:false,egressBridge:wire=>edge.send(wire),extraBindings:{SLACK_TIMEOUT_MS:timeout}});
 try{
  app=await open();const project=await app.json('/api/projects','POST',{id:'web',name:'Follow-up qualification'}),auth={Authorization:`Bearer ${project.ingestKey}`};
  await app.json('/api/projects/web/releases','POST',{name:'r1',build:'b1'});await app.json('/api/projects','POST',{id:'other',name:'Other project'});
  let destination=await app.json(base+'/destinations','POST',connect(token));
  assert.equal((await app.request(path+'/alternate','PUT',{destination:destination.id,channel:'webhook'})).status,400,'unreviewed Slack cannot become the alternate');
  assert.equal((await app.json(path)).alternate.state,'none');assert.equal(edge.calls.length,0);
  await testAndReview(app.json,base,destination.id);
  assert.equal((await app.request('/api/projects/other/follow-up/alternate','PUT',{destination:destination.id,channel:'webhook'})).status,400,'foreign-project Slack is refused');assert.equal((await app.json('/api/projects/other/follow-up')).alternate.state,'none','foreign refusal changes no alternate');
  assert.equal((await app.request(path+'/alternate','PUT',{destination:destination.id,channel:'webhook'},{Cookie:''})).status,401);
  assert.equal((await app.request(path+'/alternate','PUT',{destination:destination.id,channel:'webhook'},{Origin:'https://foreign.example'})).status,403);
  await app.json(path+'/alternate','PUT',{destination:destination.id,channel:'webhook'});
  const sourceRule=await app.json(base+'/rules','POST',rule('webhook',{destination:destination.id}));
  const capture=async name=>{edge.behavior='500';return app.json('/api/ingest/web','POST',event('synthetic-spool-'+name,{message:'Synthetic '+name,frames:[{file:name+'.js',line:1,column:0,function:'capture'}]}),auth)};
  const forIssue=async issue=>{const deliveries=await app.json(base+'/deliveries'),delivery=deliveries.find(d=>d.issue===issue);return (await app.json(path)).rows.find(r=>r.source_id===delivery.id)};
  const noticeCalls=id=>edge.calls.filter(wire=>JSON.parse(wire.body).text.includes('Item: '+id+'.'));
  const first=await capture('alternate-first');edge.behavior='posted';
  await Promise.all([app.schedule(Date.now()),app.schedule(Date.now())]);
  let row=await forIssue(first.issue),notice=row.notices[0];
  assert.equal(row.notices.length,1);assert.equal(notice.state,'completed');assert.equal(notice.code,'slack_posted');assert.equal(notice.provider,'slack');assert.match(notice.message_id,/^\d+\.\d+$/);assert.equal(notice.log.length,1);assert.equal(notice.log[0].code,'slack_posted');assert.equal(noticeCalls(row.id).length,1);
  const snapshot={id:row.id,notice:notice.id,message:notice.message_id};
  await app.json('/api/ingest/web','POST',event('synthetic-spool-alternate-first',{message:'Synthetic alternate-first',frames:[{file:'alternate-first.js',line:1,column:0,function:'capture'}]}),auth);await app.schedule(Date.now());assert.equal(noticeCalls(row.id).length,1,'replayed capture cannot duplicate its alternate notice');
  const audit=(await app.json('/api/audit/export')).rows,followFacts=audit.filter(f=>f.action==='automation.follow_up');assert.equal(followFacts.length,1,'one durable source creates one safe follow-up audit fact');assert.ok(audit.some(f=>f.action==='notification.attempt'&&f.outcome==='accepted'));
  assert.ok(!JSON.stringify([await app.json(path),audit]).includes(token));
  await app.close();app=await open();await app.schedule(Date.now()+1000);row=await forIssue(first.issue);notice=row.notices[0];assert.deepEqual({id:row.id,notice:notice.id,message:notice.message_id},snapshot);assert.equal(notice.log.length,1);assert.equal(noticeCalls(row.id).length,1,'restart cannot resend a posted notice');assert.equal((await app.json('/api/audit/export')).rows.filter(f=>f.action==='automation.follow_up').length,1,'restart retains one safe follow-up fact');
  const rate=await capture('alternate-rate');edge.behavior='rate';const started=Date.now();await app.schedule(started);row=await forIssue(rate.issue);notice=row.notices[0];assert.equal(notice.state,'queued');assert.equal(notice.code,'slack_rate_limited');assert.ok(notice.next_at>=started+60000);assert.equal(notice.message_id,null);
  const rateId=notice.id,rateRow=row.id;edge.behavior='posted';await app.schedule(started+59000);assert.equal(noticeCalls(rateRow).length,1,'Retry-After stops an early resend');
  await app.close();app=await open();await app.schedule(notice.next_at+1);row=await forIssue(rate.issue);assert.equal(row.notices[0].id,rateId);assert.equal(row.notices[0].state,'completed');assert.equal(row.notices[0].log.length,2);assert.equal(noticeCalls(rateRow).length,2);assert.ok(row.notices[0].message_id);
  // Only the edge that never answers needs a short timeout.
  const lost=await capture('alternate-lost');edge.behavior='never';await app.close();app=await open('100');await app.schedule(Date.now());row=await forIssue(lost.issue);assert.equal(row.notices[0].state,'uncertain');assert.equal(row.notices[0].code,'slack_timeout');assert.equal(row.notices[0].message_id,null);const lostId=row.id,lostNotice=row.notices[0].id;
  edge.behavior='posted';await app.close();app=await open();await Promise.all([app.schedule(Date.now()+600000),app.schedule(Date.now()+600000)]);row=await forIssue(lost.issue);assert.equal(row.notices.length,1);assert.equal(row.notices[0].id,lostNotice);assert.equal(row.notices[0].state,'uncertain');assert.equal(noticeCalls(lostId).length,1,'unknown provider effect is never resent or recursively notified');assert.equal((await app.json(path)).rows.length,3,'alternate failures never become new attention sources');
  const beforeReconcile=edge.calls.length;await app.json(path+'/'+row.id+'/reconcile','POST',{revision:row.revision,state:'accepted',evidence:'receiver_confirmed'});row=await forIssue(lost.issue);assert.equal(row.state,'completed');assert.equal(row.notices[0].state,'uncertain','source reconciliation does not fabricate an alternate recipient receipt');assert.equal(edge.calls.length,beforeReconcile);
  // Overlapping ticks: A snapshots two due notices and waits on the first at the
  // edge while B defers the second with Retry-After; A's stale snapshot must not
  // resend it. The longer timeout keeps A's first call in flight until released.
  await app.close();app=await open('10000');const overlap=[await capture('alternate-overlap-x'),await capture('alternate-overlap-y')],beforeOverlap=edge.calls.length;
  edge.behavior='hold';const tickA=app.schedule(Date.now());for(let i=0;!edge.held.length;i++){assert.ok(i<1000,'scheduler A reaches the Slack edge');await new Promise(r=>setTimeout(r,10));}
  edge.behavior='rate';const deferredAt=Date.now();await app.schedule(deferredAt);edge.behavior='posted';edge.held.shift()();await tickA;
  const pair=await Promise.all(overlap.map(c=>forIssue(c.issue))),heldText=JSON.parse(edge.calls[beforeOverlap].body).text,x=pair.find(r=>heldText.includes('Item: '+r.id+'.')),y=pair.find(r=>r!==x);
  assert.equal(noticeCalls(y.id).length,1,'stale overlapping snapshot resent the deferred notice at '+noticeCalls(y.id).map(w=>w.at).join(' and '));
  assert.equal(x.notices[0].state,'completed');assert.equal(x.notices[0].code,'slack_posted');assert.equal(noticeCalls(x.id).length,1);
  let deferred=y.notices[0];assert.equal(deferred.state,'queued');assert.equal(deferred.code,'slack_rate_limited');assert.equal(deferred.attempts,1);assert.equal(deferred.log.length,1);assert.ok(deferred.next_at>=deferredAt+60000);
  await app.schedule(deferredAt+59000);assert.equal(noticeCalls(y.id).length,1,'no tick crosses the durable Retry-After boundary early');
  await Promise.all([app.schedule(deferred.next_at+1),app.schedule(deferred.next_at+1)]);deferred=(await app.json(path)).rows.find(r=>r.id===y.id).notices[0];
  assert.equal(deferred.id,y.notices[0].id);assert.equal(deferred.state,'completed');assert.equal(deferred.log.length,2);assert.match(deferred.message_id,/^\d+\.\d+$/);assert.equal(noticeCalls(y.id).length,2,'the due retry posts once across overlapping ticks');
  // A queued, definitely rate-limited notice must not cross the old credential
  // boundary after rotation or revocation, including across a process restart.
  const held=await capture('alternate-rotation');edge.behavior='rate';await app.schedule(Date.now());row=await forIssue(held.issue);const oldNotice=row.notices[0].id;assert.equal(row.notices[0].state,'queued');
  const rotatedToken='synthetic-spool-'+crypto.randomUUID();destination=await app.json(base+'/destinations/'+destination.id,'PUT',connect(rotatedToken));const stopped=edge.calls.length;edge.behavior='posted';await app.close();app=await open();await app.schedule(Date.now()+600000);assert.equal(edge.calls.length,stopped);row=await forIssue(held.issue);assert.equal(row.notices.find(n=>n.id===oldNotice).state,'canceled');assert.equal((await app.json(path)).alternate.state,'broken');
  assert.equal((await app.request(path+'/alternate','PUT',{destination:destination.id,channel:'webhook'})).status,400,'rotation requires a new reviewed test');
  await testAndReview(app.json,base,destination.id);await app.json(path+'/alternate','PUT',{destination:destination.id,channel:'webhook'});await app.schedule(Date.now());assert.equal(edge.calls.at(-1).headers.authorization,'Bearer '+rotatedToken);
  const current=(await app.json(base+'/rules')).find(r=>r.id===sourceRule.id);await app.json(base+'/rules/'+current.id,'PUT',rule('webhook',{destination:destination.id,revision:current.revision}));
  const revoked=await capture('alternate-revoked');edge.behavior='rate';await app.schedule(Date.now());row=await forIssue(revoked.issue);assert.equal(row.notices[0].state,'queued');await app.json(base+'/destinations/'+destination.id,'DELETE');const afterRevoke=edge.calls.length;edge.behavior='posted';await app.close();app=await open();await app.schedule(Date.now()+600000);assert.equal(edge.calls.length,afterRevoke);row=await forIssue(revoked.issue);assert.equal(row.notices[0].state,'canceled');
  const archive=await archiveProjection(await app.request('/api/archive'));for(const table of ['follow_up_settings','follow_up_attention','follow_up_notices','follow_up_notice_meta','follow_up_attempts'])assert.equal(archive.data[table],undefined,'operational notice custody excluded: '+table);assert.ok(!archive.text.includes(token)&&!archive.text.includes(rotatedToken));
  const plan=await app.json('/api/projects/web/erasure');await followErasure(app.json,await app.json('/api/projects/web/erasure','POST',{confirm:'web',planHash:plan.planHash}));for(const table of ['follow_up_settings','follow_up_attention','follow_up_notices','follow_up_notice_meta','follow_up_attempts'])assert.equal((await app.db.prepare('SELECT COUNT(*) n FROM '+table).first()).n,0,'project erasure removes '+table);await app.schedule(Date.now()+600000);assert.equal(edge.calls.length,afterRevoke,'erasure never resurrects a notice');
  const erasedReplay=await app.request('/api/ingest/web','POST',event('synthetic-spool-alternate-first'),auth);assert.ok(erasedReplay.status>=400,'erased project rejects a replayed capture');assert.equal(edge.calls.length,afterRevoke);
  console.log('PROBE ALERT-002 alternate: reviewed exact-project Slack -> one posted notice, attempt, message identifier and safe follow-up fact across concurrent ticks and restart');
  console.log('PROBE ALERT-002 uncertainty: provider timeout -> uncertain once without automatic resend or recursive notices; source reconciliation preserves unknown alternate receipt');
  console.log('PROBE ALERT-002 rate: HTTP 429 with Retry-After 60 -> no early retry; restart continues the same notice and records the posted message');
  console.log('PROBE ALERT-002 retry: overlapping ticks, one waiting on a held notice while the other receives HTTP 429 Retry-After 60 -> the stale snapshot sends nothing before the durable boundary; the due retry posts the same notice once');
  console.log('PROBE ALERT-002 credentials: foreign and unreviewed alternates refused; rotation and revocation cancel old queued notices across restart');
  console.log('PROBE ALERT-002 custody: archive excludes notice queues and tokens; project erasure removes operational notice custody and no later send occurs');
 }finally{await app?.close();await rm(state,{recursive:true,force:true})}
}
