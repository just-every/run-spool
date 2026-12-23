import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {autonomousPolicy,heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {agentRuntime} from './runtime.mjs';

export async function releaseImpact(){
 const app=await agentRuntime({},undefined,{mailProvider:'none'});
 try{
  const project='checkout',other='catalog',root='/api/projects/'+project;
  const release='1.1.0',older='1.0.0',name='spool.affected.read';
  const alice='synthetic-client-alpha',bob='synthetic-client-bravo';
  await app.json('/api/organization','POST',{id:'shop',name:'Example Shop'});
  async function setup(id){
   const created=await app.json('/api/projects','POST',{id,name:id});
   for(const version of [older,release])
    await app.json('/api/projects/'+id+'/releases','POST',{name:version,build:'web-'+version});
   const headers={Cookie:'',Authorization:'Bearer '+created.ingestKey};
   const capture=async(line,client,version=release,eventId=randomUUID())=>{
    const accepted=await app.json('/api/ingest/'+id,'POST',{
     version:1,eventId,release:version,build:'web-'+version,environment:'test',client,
     type:'TypeError',message:'private-message',breadcrumbs:['private-step'],
     frames:[{file:'https://shop.example/private.js',function:'checkout',line,column:1}],
    },headers);
    return {...accepted,eventId};
   };
   const sentry=(version,user)=>app.json('/api'+new URL(created.dsn).pathname+'/store/','POST',{
    event_id:randomUUID().replaceAll('-',''),message:'private-sentry',release:version,user,
   },headers);
   return {capture,sentry};
  }
  const {capture,sentry}=await setup(project),neighbor=await setup(other);
  await app.adopt();
  let bearer=await app.token({scope:'spool:evidence'});
  const tool=(await app.mcpWithToken(bearer,'tools/list')).tools.find(t=>t.name===name);
  assert.equal(tool.annotations.readOnlyHint,true);
  assert.match(tool.description,/receipt/);
  const call=async(args,token=bearer,status=200,requestState)=>{
   const result=await app.mcpWithToken(token,'tools/call',{name,arguments:args,requestState},'2025-11-25',status);
   assert.doesNotMatch(JSON.stringify(result),/private-|synthetic-client|shop\.example|canary@|user_key|userKey|"payload"|"frames"|"breadcrumbs"/);
   return result;
  };
  const done=result=>{
   assert.equal(result.isError,false,result._meta?.['com.runeditrun/error']?.code);
   assert.equal(result._meta['com.runeditrun/untrusted'],true);
   assert.deepEqual(JSON.parse(result.content[0].text),result.structuredContent);
   return result.structuredContent;
  };
  const read=async(args,token)=>done(await call(args,token));
  const refused=async(args,code,token)=>{
   const result=await call(args,token);
   assert.equal(result.structuredContent,undefined);
   assert.equal(result._meta['com.runeditrun/error'].code,code);
  };
  const receipt=async eventId=>done(await app.call('spool.occurrences.read',{project,eventId})).received;

  const {issue}=await capture(10,bob,older),target={project,issue};
  const initial=done(await app.call('spool.issues.read',target));
  done(await app.call('spool.issues.update',{...target,revision:initial.revision,state:'resolved',
   resolution:{mode:'current'},idempotency_key:randomUUID()}));
  await capture(40,'synthetic-client-before');
  const first=await capture(10,alice);
  assert.equal(first.issue,issue);
  const from=await receipt(first.eventId);
  assert.equal((await capture(10,alice,release,first.eventId)).outcome,'duplicate');
  const foreign=await neighbor.capture(10,alice,release,first.eventId);
  assert.notEqual(foreign.issue,issue);
  await capture(10,alice);
  await capture(10,bob);
  const fourth=await capture(10);
  const noisy=await capture(20,alice);
  for(let i=0;i<4;i++)await capture(20,alice);
  const unknown=await capture(30);
  await capture(30);
  await capture(10,'synthetic-client-delayed',older);
  const to=await receipt((await capture(10,'synthetic-client-outside')).eventId);
  await capture(10,undefined,older);
  const window={project,release,from,to},query={...window,limit:1};
  const page=await read(query);
  assert.deepEqual(page.scope,{...window,from_iso:new Date(from).toISOString(),to_iso:new Date(to).toISOString(),issue:null,status:'all'});
  assert.deepEqual(page.totals,{issues:3,events:11,affectedUsers:2,unattributed:3,historicalEvents:0});
  assert.equal(page.coverage.releaseRegistered,true);
  assert.equal(page.coverage.retentionMayOverlap,false);
  assert.equal(page.issues.length,1);
  const [top]=page.issues;
  assert.deepEqual(top,{id:issue,url:`https://spool.example/projects/${project}/issues/${issue}`,state:'open',priority:'high',activeRegression:{release,build:'web-1.1.0'},
   events:4,affectedUsers:2,unattributed:1,historicalEvents:0,firstReceived:from,firstReceived_iso:new Date(from).toISOString(),
   lastReceived:await receipt(fourth.eventId),lastReceived_iso:new Date(await receipt(fourth.eventId)).toISOString()});
  const second=await read({...query,cursor:page.next}),third=await read({...query,cursor:second.next});
  assert.deepEqual(second.totals,page.totals);
  assert.deepEqual([second.issues[0].id,third.issues[0].id,third.next],[noisy.issue,unknown.issue,null]);
  assert.deepEqual([third.issues[0].affectedUsers,third.issues[0].unattributed],[null,2]);
  const ranked=await read({...window,sort:'occurrences'});
  assert.deepEqual(ranked.issues.map(i=>[i.id,i.events,i.affectedUsers]),[[noisy.issue,5,1],[issue,4,2],[unknown.issue,2,null]]);
  assert.deepEqual((await read({...window,issue})).issues,[top]);
  assert.equal((await read({...window,issue:unknown.issue})).totals.affectedUsers,null);
  const old=await read({...window,release:older,issue});
  assert.deepEqual([old.totals.events,old.totals.affectedUsers,old.issues[0].activeRegression],[1,1,top.activeRegression]);
  // Several releases at once: a person seen in both releases, or in several issues, counts once.
  const across=await read({project,from:from-1e6,to:to+1e6}),perRelease=[await read({...window,release,from:from-1e6,to:to+1e6}),await read({...window,release:older,from:from-1e6,to:to+1e6})];
  assert.deepEqual([across.scope.release,across.coverage.releaseRegistered],[null,null]);
  assert.equal(across.totals.events,perRelease[0].totals.events+perRelease[1].totals.events);
  assert.deepEqual([across.totals.affectedUsers,...perRelease.map(r=>r.totals.affectedUsers)],[5,4,2],'Bob met both releases');
  const every={project,from:from-1e6,to:to+1e6,limit:1},step=await read({...every,cursor:(await read(every)).next});
  assert.deepEqual([step.totals,step.issues[0].id],[across.totals,across.issues[1].id]);
  await refused({...every,to:every.from},'invalid_arguments');
  const current=done(await app.call('spool.issues.read',target));
  assert.deepEqual([current.id,current.last_release,current.count,current.attention.payload.release.name],[top.id,older,8,release]);
  const search=done(await app.call('spool.issues.search',{project,release}));
  assert.equal(search.rows.find(row=>row.id===issue).count,8,'Ordinary search still counts the whole issue');
  const legacy=await read(target);
  assert.deepEqual([legacy.version,legacy.events,legacy.rows],[1,8,undefined]);
  const empty=await read({...window,status:'resolved'});
  assert.deepEqual([empty.issues,empty.totals.events,empty.totals.affectedUsers,empty.next],[[],0,null,null]);
  for(const change of [{release:older},{from:from+1},{to:to+1},{status:'open'},{sort:'occurrences'},{issue},{project:other},{limit:2},{cursor:'broken'}])
   await refused({...query,cursor:page.next,...change},'native_refused');
  for(const args of [{project},{...target,release},{...target,from,to},{...window,to:from},{...window,from:-1},
   {...window,limit:26},{...window,issue:'checkout'},{...window,to:2**53}])await refused(args,'invalid_arguments');

  const grant=await app.json(root+'/keys','POST',{kind:'agent'});
  assert.deepEqual(await read(query,grant.key),page);
  await refused({...window,project:other},'not_found',grant.key);
  await refused({...window,issue:foreign.issue},'not_found');
  assert.deepEqual((await read({...window,project:other})).issues.map(row=>row.id),[foreign.issue]);
  await refused({project:other,from,to},'not_found',grant.key);
  assert.equal((await call(query,await app.token({scope:'spool:issues'}),403)).error.data.code,'insufficient_scope');
  console.log('Release window through MCP',page.totals,'users in occurrence order',ranked.issues.map(i=>i.affectedUsers));

  // Retained Sentry identity follows the current native policy. An event with
  // no release cannot be attributed to this release, even in the same issue.
  const user={email:'canary@example.test'};
  await sentry(release,user);
  await sentry(release,user);
  await sentry(release);
  await sentry(undefined,user);
  const recent={project,release,from:to+1,to:Date.now()+1};
  const kept=await read(recent);
  assert.deepEqual([kept.totals.events,kept.totals.affectedUsers,kept.totals.unattributed,kept.coverage.projectEventsWithoutRelease],[3,1,1,1]);
  const policy={id:'drop',email:'drop',username:'drop',ip_address:'drop'};
  const preview=await app.json(root+'/identity-policy/preview','POST',{policy});
  await app.json(root+'/identity-policy','PUT',{policy,revision:preview.revision,token:preview.token});
  const dropped=await read(recent);
  assert.deepEqual([dropped.totals.events,dropped.totals.affectedUsers,dropped.totals.unattributed],[3,null,3]);
  assert.deepEqual((await read(query)).totals,page.totals);

  // Page across the default bound with equal measures and no known users.
  // A separate release filter cannot rely on the first issue-search page.
  const start=Date.now();
  const ids=[];
  for(let line=50;line<77;line++)ids.push((await capture(line)).issue);
  const many={project,release,from:start,to:Date.now()+1};
  const head=await read(many),tail=await read({...many,cursor:head.next});
  assert.deepEqual([head.issues.length,tail.issues.length,tail.next],[25,2,null]);
  assert.equal(head.totals.affectedUsers,null);
  assert.equal(head.totals.unattributed,27);
  assert.deepEqual([...head.issues,...tail.issues].map(r=>r.id).sort(),ids.sort());
  assert.deepEqual((await read({...many,issue})).issues,[]);
  assert.equal((await read({...many,release:'absent'})).coverage.releaseRegistered,false);
  assert.equal((await read({...many,release:'192.0.2.15'})).scope.release,null);

  const approval=heldPolicy();approval.rules=approval.rules.filter(r=>r.class!=='standard');
  await app.adopt(approval);
  const held=await call(query);
  assert.ok(held.requestState);
  assert.equal(held.structuredContent,undefined);
  await app.adopt();
  const retry=await call(query,bearer,200,held.requestState);
  assert.equal(retry.requestState,held.requestState);
  assert.equal(retry.structuredContent,undefined);
  const blocked=autonomousPolicy();blocked.rules.push({id:'block',class:'standard',do:'blocked'});
  await app.adopt(blocked);
  await refused(query,'policy_blocked');
  await app.adopt(undefined,{paused:true});
  await refused(query,'agents_paused');
  await app.adopt(undefined,{revoked:{agents:[],consents:[app.context.consent]}});
  assert.equal((await call(query,bearer,401)).httpStatus,401);
  await app.adopt();
  bearer=await app.token({scope:'spool:evidence'});
  await app.json(root+'/keys/'+grant.hash,'DELETE');
  assert.equal((await call(query,grant.key,401)).httpStatus,401);
  await app.json(root+'/retention','POST',{cutoff:to,apply:true});
  const expired=await read(query);
  assert.deepEqual([expired.totals.events,expired.totals.affectedUsers,expired.issues,expired.next],[0,null,[],null]);
  assert.equal(expired.coverage.projectRemovalCutoff,to);
  assert.equal(expired.coverage.retentionMayOverlap,true);
  assert.equal((await read(recent)).coverage.retentionMayOverlap,false);
  assert.equal((await read({...window,project:other})).totals.events,1);
  await app.detach();
  assert.equal((await call(query,bearer,401)).httpStatus,401);
  console.log('MCP identity drop, project scope, held approval, revocation, retention and Stop passed');
 }finally{await app.stop();}
}

if(import.meta.main)await releaseImpact();
