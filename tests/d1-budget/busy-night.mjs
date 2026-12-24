import assert from 'node:assert/strict';
import {testOwner} from '../auth.mjs';

// Thirty projects reach their digest hour while archives, snoozes, deployment deadlines and retention are due as well.
// D1 refuses the 51st call of a run, as on Workers Free. The mail provider asks for a pause, then does not answer, then recovers.
const minute=60000,day=1440*minute,count=30,members=6,shared=10,callLimit=50;
const name=k=>'n'+String(k).padStart(2,'0'),issue=n=>n.toString(16).padStart(64,'0'),date=time=>new Date(time).toISOString().slice(0,10);
export async function busyNight({db,worker,origin}){
 const q=(sql,...values)=>db.prepare(sql).bind(...values),all=async(sql,...values)=>(await q(sql,...values).all()).results;
 const now=(Math.floor(Date.now()/day)+1)*day+9*60*minute,past=now-30*day;
 const write=async list=>{for(let i=0;i<list.length;i+=400)await db.batch(list.slice(i,i+400))};
 const each=(n,row)=>Array.from({length:n},(_,k)=>row(k)).flat();
 const addIssue=(n,project,state='open')=>q("INSERT INTO issues(id,project,fingerprint,algorithm,title,state,count,first_seen,last_seen) VALUES(?,?,?,'js-frame-v1',?,?,1,?,?)",issue(n),project,'f'+n,'Error: boom '+n,state,now-day-minute,now-day);
 await write([
  ...each(count,k=>[q('INSERT INTO projects(id,name,created) VALUES(?,?,?)',name(k),'Night '+k,past),
   q("INSERT INTO releases(project,name,seq,build,created) VALUES(?,'r1',1,'b1',?)",name(k),past),addIssue(k+1,name(k)),
   q("INSERT INTO alert_destinations(id,project,label,recipient,created) VALUES(?,?,'Team',?,?)",'dest-'+k,name(k),`team-${k}@example.com`,past),
   q("INSERT INTO alert_digest_settings(project,timezone,destination,daily,personal_daily,hour,created,updated) VALUES(?,'UTC',?,1,1,9,?,?)",name(k),'dest-'+k,past,past)]),
  // The first three projects also have a day of retention due.
  ...each(count,k=>k<3?each(3,e=>q("INSERT INTO events(id,project,issue,release,release_seq,build,environment,payload,digest,diagnostic,received,occurrence,historical) VALUES(?,?,?,'r1',1,'b1','production','{}','d','{}',?,?,0)",(k*3+e+1).toString(16).padStart(32,'0'),name(k),issue(k+1),now-95*day,crypto.randomUUID()))
   :[q("INSERT INTO retention_runs(project,generation,last_day,last_run,lease_until,status,remaining) VALUES(?,'g',?,?,0,'complete',0)",name(k),Math.floor(now/day),now-minute)]),
  q("INSERT INTO spool_organizations(id,name,created) VALUES('night','Night',?)",past),
  ...each(shared,k=>q("INSERT INTO spool_project_teams(project,organization,team) VALUES(?,'night','core')",name(k))),
  ...each(members,m=>[
   q("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,?,'Member','member','active',1,?)",'op'+m,`member${m}@example.com`,past),
   q("INSERT INTO spool_members(id,organization,operator_id,email,name,role,state,version,created) VALUES(?,'night',?,?,'Member','member','active',1,?)",'m'+m,'op'+m,`member${m}@example.com`,past),
   ...each(shared,k=>k%2===m%2?q("INSERT INTO spool_project_grants(member,project,role,created) VALUES(?,?,'member',?)",'m'+m,name(k),past):[]),
   q("INSERT INTO spool_team_digest_settings(organization,team,member,timezone,daily,weekly,hour,created,updated) VALUES('night','core',?,'UTC',1,0,9,?,?)",'m'+m,past,past)]),
  // Half of the archives are over; the others hold for another month.
  ...each(60,i=>[addIssue(100+i,name(i%4),'suppressed'),q("INSERT INTO issue_suppressions(id,project,issue,mode,reason,deadline,started,state,historical,observed_count) VALUES(?,?,?,'until','later',?,?,'active',0,0)",(i%2?'holds-':'over-')+i,name(i%4),issue(100+i),i%2?now+30*day:now-minute,past)]),
  ...each(6,k=>[q("INSERT INTO alert_snoozes(id,project,scope,target,until,created) VALUES(?,?,'project',?,?,?)",'z'+k,name(k),name(k),now-minute,now-day),
   q("INSERT INTO deployment_runs(project,id,release,build,environment,repository,commit_sha,included_commits,started_at,deadline,destination,actor,created) VALUES(?,'d1','r1','b1','production','https://example.com/r',?,'[]',?,?,?,'actor',?)",name(k),'a'.repeat(40),now-day,now-minute,'dest-'+k,now-day),
   q("INSERT INTO deployment_steps VALUES(?,'d1','c1',1,'started',0,NULL,?,?,'actor','x')",name(k),now-day,now-day)]),
 ]);
 const meter=async query=>(await fetch(`${origin}/__d1_meter?reset=1&${query}`,{headers:{Connection:'close'}})).json();
 const mails=[],costs=[];
 const run=async(time,answer='200')=>{
  await meter(`limit=${callLimit}&answer=${answer}`);const {outcome}=await worker.scheduled({scheduledTime:new Date(time),cron:'* * * * *'}),{calls,offered}=await meter('limit=0&answer=200');
  assert.equal(outcome,'ok',`a run of the busy night failed after ${calls} D1 calls`);assert.ok(calls<=callLimit);
  costs.push(calls);mails.push(...offered);return {calls,offered};
 };
 const waiting=async()=>(await all(`SELECT (SELECT COUNT(*) FROM alert_scheduled_mail WHERE state IN ('queued','running'))+(SELECT COUNT(*) FROM spool_team_mail WHERE state IN ('queued','running'))
  +(SELECT COUNT(*) FROM follow_up_notices WHERE state IN ('queued','running'))+(SELECT COUNT(*) FROM events WHERE received<?) n`,now-90*day))[0].n;
 // A run delivered twice in its minute, a provider that asks for a pause for two minutes, and one that does not answer.
 await run(now);await run(now);
 const paused=[await run(now+minute,'429'),await run(now+2*minute,'429')];
 assert.ok(paused.every(({offered})=>offered.filter(mail=>!mail.key.startsWith('deployment-')).length<=1),'a provider that asks for a pause is offered nothing more in that run');
 const silent=await run(now+3*minute,'down');assert.ok(silent.offered.length,'mail was offered while the provider was down');
 let m=4;for(;m<60&&(m<14||await waiting());m++)await run(now+m*minute);
 assert.equal(await waiting(),0,'the backlog drained');

 const accepted=mails.filter(mail=>mail.answer==='200'),keys=accepted.map(mail=>mail.key),to=new Map(accepted.map(mail=>[mail.key,mail.to]));
 assert.equal(new Set(keys).size,keys.length,'every notice was accepted once');
 const kept=await all("SELECT id,project,kind,scope,state,period FROM alert_scheduled_mail"),team=await all('SELECT id,member,state,projects,body FROM spool_team_mail');
 assert.deepEqual(kept.filter(row=>row.kind==='daily').map(row=>[row.project,row.scope,row.period]).sort().map(String),
  each(count,k=>['personal','project'].map(scope=>String([name(k),scope,`${date(now-day)}..${date(now)}`]))),'each project has one digest of each kind');
 assert.equal(kept.filter(row=>row.kind==='resumption').length,6);
 for(const row of kept){assert.equal(row.state,'accepted');assert.deepEqual(to.get(row.id),[row.scope==='personal'?testOwner:`team-${Number(row.project.slice(1))}@example.com`],'a digest goes to its own readers');}
 assert.equal(team.length,members);
 for(const row of team){
  const m=Number(row.member.slice(1)),own=Array.from({length:shared},(_,k)=>k).filter(k=>k%2===m%2).map(name);
  // Offered while the provider was silent, a team digest is recorded as uncertain and not repeated; every other is accepted.
  const offers=mails.filter(mail=>mail.key===row.id&&mail.answer!=='429');assert.equal(offers.length,1,'a team digest is not repeated');
  assert.equal(row.state,offers[0].answer==='200'?'accepted':'uncertain');assert.deepEqual(offers[0].to,[`member${m}@example.com`]);assert.deepEqual(JSON.parse(row.projects),own);
  assert.deepEqual([...row.body.matchAll(/^Project (\S+): /gm)].map(match=>match[1]),own,'a member reads only of projects they were given');
 }
 // A deadline notice is offered once, whatever the provider answered: a second mail could be a duplicate.
 const deadlines=mails.filter(mail=>mail.key.startsWith('deployment-'));
 assert.equal(deadlines.length,6);assert.equal(new Set(deadlines.map(mail=>mail.key)).size,6);
 assert.deepEqual(await all('SELECT i.state issue,z.state,COUNT(*) n FROM issue_suppressions z JOIN issues i ON i.id=z.issue GROUP BY 1,2 ORDER BY 2'),[{issue:'suppressed',state:'active',n:30},{issue:'open',state:'expired',n:30}],'only archives that are over reopen');
 assert.deepEqual((await all("SELECT issue,COUNT(*) n FROM issue_activity WHERE kind='suppression_expired' GROUP BY 1 HAVING n<>1")),[],'an issue reopens once');
 // With everything sent, a digest quarter hour and the minutes after it leave the run to other work.
 const night=costs.length,sent=accepted.length,quarter=now+(Math.ceil(m/15)+1)*15*minute,steady=[await run(quarter),await run(quarter+minute),await run(quarter+2*minute)];
 assert.deepEqual(steady.flatMap(({offered})=>offered),[],'nothing is sent again');
 assert.ok(steady[0].calls<=15&&steady[2].calls<=3,`steady runs took ${steady.map(({calls})=>calls).join('/')} D1 calls`);
 return {runs:costs.slice(0,night),steady:steady.map(({calls})=>calls),sent};
}
