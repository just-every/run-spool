import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {nativeSponsor} from './people.mjs';
import {agentRuntime} from './runtime.mjs';

export async function issueRecurrence(){
 const app=await agentRuntime();
 try{
  const project='checkout',neighbor='billing';
  await app.json('/api/organization','POST',{id:'example',name:'Example Shop'});
  async function setup(id){
   const created=await app.json('/api/projects','POST',{id,name:id});
   for(const name of ['0.9.0','1.0.0','1.1.0'])await app.json('/api/projects/'+id+'/releases','POST',{name,build:'web-'+name});
   return (eventId,release='1.0.0')=>app.json('/api/ingest/'+id,'POST',{
    version:1,eventId,release,build:'web-'+release,environment:'test',type:'TypeError',message:'Cart failed token=private-canary',
    frames:[{file:'https://shop.example/cart.js',function:'cart',line:15,column:4}],breadcrumbs:['private-breadcrumb'],
   },{Authorization:'Bearer '+created.ingestKey,Cookie:''});
  }
  const send=await setup(project),other=await setup(neighbor);
  await app.adopt();
  const {claims}=await nativeSponsor(app,{project,name:'Triage member',email:'triage@spool.test'});
  const {issue}=await send('event-1'),foreign=await other('event-1'),target={project,issue};
  const code=r=>r._meta?.['com.runeditrun/error']?.code;
  const call=async(method,args)=>{
   const result=await app.call('spool.issues.'+method,args,claims);
   assert.doesNotMatch(JSON.stringify(result),/private-canary|private-breadcrumb|cart\.js|"events"|"trigger"/);
   return result;
  };
  const done=r=>{assert.equal(r.isError,false,code(r));return r.structuredContent;};
  const read=async()=>done(await call('read',target));
  assert.equal((await send('event-2')).issue,issue);
  assert.equal((await send('event-1')).outcome,'duplicate');
  const initial=await read();
  assert.deepEqual([initial.state,initial.count,initial.last_release],['open',2,'1.0.0']);
  const ack=done(await call('update',{...target,state:'acknowledged',revision:initial.revision,idempotency_key:randomUUID()}));
  assert.equal(ack.state,'acknowledged');
  const resolve={...target,state:'resolved',resolution:{mode:'current'},revision:ack.revision,idempotency_key:randomUUID()};
  const receipt=done(await call('update',resolve));
  assert.equal(receipt.state,'resolved');
  await send('event-3','0.9.0');
  const delayed=await read();
  assert.deepEqual([delayed.state,delayed.count,delayed.last_release,delayed.resolution_release,delayed.attention],['resolved',3,'0.9.0','1.0.0',null]);
  assert.deepEqual(delayed.recurrence,{sameRelease:0,olderRelease:1,regressions:0});
  await send('event-4');
  assert.equal((await read()).state,'resolved');
  await send('event-5','1.1.0');
  const reopened=await read();
  assert.deepEqual([reopened.state,reopened.count,reopened.resolution_release,reopened.attention.kind],['open',5,'1.0.0','regression']);
  assert.deepEqual(reopened.attention.payload.release,{name:'1.1.0',build:'web-1.1.0',sequence:3});
  assert.deepEqual(reopened.recurrence,{sameRelease:1,olderRelease:1,regressions:1});
  await app.restart();
  assert.equal((await send('event-5','1.1.0')).outcome,'duplicate');
  assert.deepEqual(done(await call('update',resolve)),receipt);
  assert.equal(code(await call('update',{...resolve,idempotency_key:randomUUID()})),'revision_conflict');
  assert.deepEqual(await read(),reopened);
  const outcomes=done(await app.call('spool.outcomes.read',{project},claims));
  assert.equal(outcomes.rows.find(row=>row.reason==='duplicate').count,2);
  await send('event-6','0.9.0');
  const latest=await read();
  // The queue and the export tell the same fix release and return as the issue itself, also once it is resolved again.
  const listed=async()=>{for(const method of ['search','export']){
   const row=done(await call(method,{project})).rows.find(r=>r.id===issue),now=await read();
   assert.deepEqual([row.state,row.resolution_mode,row.resolution_release,row.regressions],[now.state,now.resolution_mode,now.resolution_release,now.recurrence.regressions],method);}};
  await listed();
  assert.deepEqual([latest.count,latest.last_release,latest.attention.id,latest.recurrence.regressions],[6,'0.9.0',reopened.attention.id,1]);
  done(await call('update',{...target,state:'resolved',resolution:{mode:'named',release:'1.1.0'},revision:latest.revision,idempotency_key:randomUUID()}));
  await listed();
  assert.deepEqual([(await read()).resolution_release,(await read()).attention],['1.1.0',null]);
  for(const id of [project,neighbor])assert.equal(code(await call('read',{project:id,issue:foreign.issue})),'not_found');
  await app.adopt(undefined,{revoked:{agents:[],consents:[app.context.consent]}});
  assert.equal((await app.mcp('tools/call',{name:'spool.issues.update',arguments:resolve},claims,'2025-11-25',401)).httpStatus,401);
  await app.adopt();
  await app.detach();
  assert.equal((await app.mcp('tools/call',{name:'spool.issues.read',arguments:target},claims,'2025-11-25',401)).httpStatus,401);
 }finally{await app.stop();}
}
