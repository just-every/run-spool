import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {signIn} from './auth.mjs';
import {startTestWorker} from './worker.mjs';

// Use a separate Worker so a scheduled turn and deliberately incomplete
// evidence cannot affect any other project in the reporting journey.
export async function reportSuppressionFlow(){
 const worker=await startTestWorker(15689);
 try {
  const {origin}=worker,cookie=await signIn(origin),db=await worker.db();
  async function json(path,method='GET',body,headers={}){
   const response=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
   assert.ok(response.ok,`${method} ${path} returned ${response.status}`);
   return response.json();
  }
  const project=await json('/api/projects','POST',{id:'report-ignore',name:'Fictional checkout'}),root='/api/projects/'+project.id;
  await json(root+'/releases','POST',{name:'checkout',build:'web'});
  for(const type of ['OrdinaryError','IgnoredError']){
   await json('/api/ingest/'+project.id,'POST',{version:1,eventId:'report-'+type,release:'checkout',build:'web',environment:'test',
    type,message:'Checkout unavailable',frames:[{file:'/app/checkout.js',function:type,line:12,column:0}],breadcrumbs:[]},
    {Authorization:'Bearer '+project.ingestKey,Cookie:''});
  }
  const issues=()=>json(root+'/issues'),queue=await issues();
  assert.equal(queue.length,2);
  const {id}=queue.find(row=>row.title.startsWith('IgnoredError')),path=root+'/issues/'+id;
  const current=async()=>(await issues()).find(row=>row.id===id);
  const archive=async suppression=>{
   const url=path+'/suppression',input={version:(await json(url)).version,suppression,apply:false};
   const {preview}=await json(url,'POST',input);
   await json(url,'POST',{...input,apply:true,preview});
  };
  const reminders=async()=>(await json(root+'/follow-up')).rows.filter(row=>row.source_id.startsWith('suppression:'));
  const day=86400000,midnight=Math.floor(Date.now()/day)*day,birth=midnight-7200000,start=midnight-3600000,deadline=midnight-60000;
  await archive({mode:'until',until:Date.now()+day,reason:'Wait for checkout maintenance'});
  // Relocate the real captures and decision. A late scheduled turn crosses the UTC boundary.
  const q=(sql,...args)=>db.prepare(sql).bind(...args);
  await db.batch([
   q('UPDATE issues SET first_seen=?,last_seen=? WHERE project=?',birth,birth,project.id),
   q('UPDATE events SET received=? WHERE project=?',birth,project.id),
   q("UPDATE audit SET created=? WHERE project=? AND kind='capture_history_started'",birth,project.id),
   q("UPDATE alerts SET created=? WHERE project=? AND kind='new_issue'",birth,project.id),
   q('UPDATE issue_suppressions SET started=?,deadline=? WHERE project=?',start,deadline,project.id),
   q("UPDATE issue_activity SET created=? WHERE project=? AND kind='state'",start,project.id),
   q("UPDATE issue_activity SET created=?,detail=json_set(detail,'$.deadline',?) WHERE project=? AND kind='suppression_started'",start,deadline,project.id),
  ]);
  const report=(from,to)=>json('/api/reports?'+new URLSearchParams({projects:project.id,from,to,timeZone:'UTC'}));
  const yesterday=()=>report(midnight-day,midnight);
  const counts=({open,suppressed,excluded})=>[open,suppressed,excluded];
  const before=await yesterday();
  assert.equal((await current()).state,'suppressed');
  assert.equal((await reminders()).length,0);
  assert.ok((await worker.scheduled(midnight)).ok);
  const reopened=await issues(),attention=await reminders(),history=(await json(path+'/suppression')).history;
  assert.equal(history[0].state,'expired');
  assert.equal(history[0].ended,midnight);
  assert.equal((await current()).state,'open');
  assert.equal(attention.length,1);
  assert.equal(attention[0].state,'overdue');
  const after=await yesterday(),today=await report(midnight,Date.now()+1);
  console.log('UTC open/ignored/excluded', {before:counts(before.backlog.end),after:counts(after.backlog.end),today:counts(today.backlog.end)});
  assert.deepEqual(counts(before.backlog.end),[1,1,0]);
  assert.deepEqual(after.backlog,before.backlog);
  assert.deepEqual(after.durations,before.durations);
  assert.deepEqual(after.buckets,before.buckets);
  assert.equal(after.backlog.newIssues,2);
  assert.deepEqual(today.backlog.start,after.backlog.end);
  assert.deepEqual(counts(today.backlog.end),[2,0,0]);
  assert.deepEqual([today.backlog.newIssues,today.backlog.regressions,today.backlog.resolutions],[0,0,0]);
  assert.deepEqual(counts((await report(birth,start)).backlog.end),[2,0,0]);
  assert.deepEqual((await yesterday()).backlog,after.backlog);
  assert.deepEqual(await issues(),reopened);
  assert.deepEqual(await reminders(),attention);
  assert.deepEqual((await json(path+'/suppression')).history,history);

  // Ending a replacement manually is a resolution, never a scheduled reopen.
  await archive({mode:'snooze',durationMs:day,reason:'Observe recovery'});
  await archive({mode:'forever',reason:'Await review'});
  await json(path,'PATCH',{revision:(await current()).revision,state:'resolved',resolution:'plain'});
  const manual=await report(midnight,Date.now()+1);
  assert.equal(manual.backlog.end.resolved,1);
  assert.equal(manual.backlog.resolutions,1);
  assert.deepEqual(counts(manual.backlog.end),[1,0,0]);
  assert.deepEqual((await yesterday()).backlog,after.backlog);

  // Bulk ignore also writes a triage audit. Reopening by hand ends it without an expiry.
  const bulk={issues:[{id,revision:(await current()).revision}],state:'suppressed',apply:false,
   suppression:{mode:'forever',reason:'Monitor the next repair'}};
  const {preview}=await json(root+'/bulk-triage','POST',bulk);
  await json(root+'/bulk-triage','POST',{...bulk,apply:true,preview});
  assert.deepEqual(counts((await report(midnight,Date.now()+1)).backlog.end),[1,1,0]);
  await json(path,'PATCH',{revision:(await current()).revision,state:'open'});
  assert.deepEqual(counts((await report(midnight,Date.now()+1)).backlog.end),[2,0,0]);
  assert.deepEqual((await yesterday()).backlog,after.backlog);

  // A later write of the same state cannot supply a missing manual decision.
  await json(path,'PATCH',{revision:(await current()).revision,state:'open'});
  const decision=await q(`SELECT id,detail FROM audit WHERE project=? AND kind='triage'
   AND json_extract(detail,'$.issue')=? AND json_extract(detail,'$.state')='open' ORDER BY created,rowid LIMIT 1`,project.id,id).first();
  assert.deepEqual((await yesterday()).backlog,after.backlog);
  await q("UPDATE audit SET detail=json_remove(detail,'$.state') WHERE id=?",decision.id).run();
  assert.deepEqual(counts((await yesterday()).backlog.end),[1,0,1]);
  await q('UPDATE audit SET detail=? WHERE id=?',decision.detail,decision.id).run();
  assert.deepEqual((await yesterday()).backlog,after.backlog);

  // A later matching current state must not conceal gaps in the old interval.
  await q("DELETE FROM issue_activity WHERE project=? AND issue=? AND kind='suppression_expired'",project.id,id).run();
  const gap=await yesterday();
  assert.deepEqual(counts(gap.backlog.end),[1,0,1]);
  assert.deepEqual(gap.backlog.excludedIssues.map(row=>row.issue),[id]);
  assert.match(gap.backlog.excludedIssues[0].reason,/suppression/i);
  assert.equal(gap.volume.events,2);
  assert.equal(gap.backlog.newIssues,1);
  assert.equal((await current()).state,'open');
  assert.equal(gap.durations.repair.excludedIssues.find(row=>row.issue===id).reason,gap.backlog.excludedIssues[0].reason);
 } finally {await worker.stop()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await reportSuppressionFlow();
