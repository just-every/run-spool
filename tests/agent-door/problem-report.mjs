import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {agentRuntime} from './runtime.mjs';

// A person reports a problem elsewhere with a time and what they did. The agent
// finds the error, keeps the reason with the issue and checks the fixed release.
export async function problemReport(){
 const app=await agentRuntime();
 try{
  await app.json('/api/organization','POST',{id:'tickets',name:'Example Tickets'});
  const project='box-office',root='/api/projects/'+project;
  const created=await app.json('/api/projects','POST',{id:project,name:'Box office'}),{ingestKey}=created;
  for(const name of ['2.4.0','2.4.1'])await app.json(root+'/releases','POST',{name,build:'web-'+name});
  const capture=async(message,fn,breadcrumbs,release='2.4.0')=>{
   const eventId=randomUUID();
   const answer=await app.json('/api/ingest/'+project,'POST',{version:1,eventId,release,build:'web-'+release,environment:'production',client:'synthetic-client-'+randomUUID(),type:'TypeError',message,breadcrumbs,frames:[{file:'https://tickets.example/assets/checkout.js',function:fn,line:12,column:4}]},{Cookie:'',Authorization:'Bearer '+ingestKey});
   assert.equal(answer.outcome,'accepted');
   return {eventId,issue:answer.issue};
  };
  const seat='Missing seat',payment='Payment session expired';
  const met=await capture(seat,'confirmSeat',['seat map opened','pay button pressed reader@example.test']);
  // The packet keeps the ten newest events; the reported one is older than that.
  for(let n=0;n<11;n++)await capture(seat,'confirmSeat',['ticket list opened']);
  const paid=await capture(payment,'confirmPayment',['card form opened']);
  await capture(payment,'confirmPayment',['card form opened'],'2.4.1');
  await app.adopt();
  const call=(name,args)=>app.call('spool.'+name,{project,...args});
  const read=async(name,args)=>{const answer=await call(name,args);assert.equal(answer.isError,false,JSON.stringify(answer._meta));return answer.structuredContent;};
  const code=answer=>answer._meta['com.runeditrun/error'].code;

  const at=(await read('occurrences.read',{eventId:met.eventId})).received;
  const near=await read('occurrences.list',{from:at,to:at+600000,release:'2.4.0',order:'oldest'});
  assert.deepEqual(near.filters,{issue:null,q:'',release:'2.4.0',from:at,from_iso:new Date(at).toISOString(),to:at+600000,to_iso:new Date(at+600000).toISOString()});
  assert.equal(near.total,13);
  const row=near.rows.find(item=>item.id===met.eventId);
  assert.equal(row.function,'confirmSeat');
  assert.deepEqual([row.steps.length,row.steps[0]],[2,'seat map opened']);
  assert.doesNotMatch(JSON.stringify(near),/reader@example|synthetic-client/);
  assert.equal(near.rows.filter(item=>item.steps.includes('seat map opened')).length,1,'Steps tell one occurrence from the others');
  assert.equal((await read('occurrences.list',{from:0,to:at})).total,0);
  assert.equal(code(await call('occurrences.list',{from:at,to:at})),'native_refused');
  assert.deepEqual((await read('occurrences.list',{eventId:met.eventId})).filters,{issue:null,q:''},'An ignored selector is visibly absent');
  assert.equal((await read('issues.search',{state:'resolved'})).filters.status,'all');

  // The window belongs to the cursor, so a later page cannot silently widen.
  const all=await read('occurrences.list',{from:at,issue:met.issue});
  assert.equal(all.total,12);assert.equal(all.next,null);
  for(let n=0;n<14;n++)await capture(seat,'confirmSeat',['ticket list opened']);
  const first=await read('occurrences.list',{from:at,issue:met.issue});
  assert.equal((await read('occurrences.list',{from:at,issue:met.issue,cursor:first.next})).rows.length,1);
  assert.equal(code(await call('occurrences.list',{from:at-1,issue:met.issue,cursor:first.next})),'native_refused');

  // Short ids name the same issue wherever one is read or annotated.
  const issue=(await read('issues.read',{issue:met.issue})).short_id;
  assert.equal((await read('occurrences.list',{issue})).filters.issue,met.issue);
  const window={release:'2.4.0',from:at,to:at+600000};
  assert.equal((await read('affected.read',{...window,issue})).scope.issue,met.issue);
  await read('issues.comment',{issue,body:'Matched the reported time and steps.',idempotency_key:randomUUID()});
  assert.match(JSON.stringify(await read('issues.discussion',{issue:met.issue})),/Matched the reported time/);
  const repair=await read('repairs.record',{issue,link:'https://github.com/just-every/run-spool/pull/1',idempotency_key:randomUUID()});
  assert.equal((await read('repairs.read',{issue})).repairs[0].id,repair.id);
  for(const name of ['occurrences.list','repairs.read'])assert.equal(code(await call(name,{issue:'OTHER-1'})),'not_found');

  // The fixed release has traffic, and none of it is this error.
  assert.equal((await read('occurrences.list',{issue,release:'2.4.1',from:at})).total,0);
  const used=await read('occurrences.list',{release:'2.4.1',from:at});
  assert.deepEqual([used.total,used.rows[0].issue],[1,paid.issue]);
  // The signed-in page's API keeps its own shape.
  const page=await app.json(root+'/occurrences?release=2.4.1');
  assert.equal(page.total,28);assert.equal(page.filters,undefined);assert.equal(page.rows[0].steps,undefined);
  const {key}=await app.json(root+'/keys','POST',{kind:'agent'});
  const alias=await app.json(root+'/occurrences?release=2.4.1','GET',undefined,{Cookie:'',Authorization:'Bearer '+key});
  assert.equal(alias.total,1);assert.deepEqual(Object.keys(alias.rows[0]),Object.keys(page.rows[0]));
  // A search never confirms a local variable or source line that the packet withholds.
  const dsn=new URL(created.dsn),sent=await fetch(`${app.origin}/api/${dsn.pathname.slice(1)}/envelope/?sentry_key=${dsn.username}&sentry_version=7`,{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}\n{"type":"event"}\n'+JSON.stringify({event_id:randomUUID().replaceAll('-',''),platform:'javascript',release:'2.4.1',dist:'web-2.4.1',exception:{values:[{type:'SeatError',value:'Seat map unavailable',stacktrace:{frames:[{filename:'https://tickets.example/assets/map.js',function:'drawMap',lineno:3,colno:4,vars:{row:'withheld-local-value'}}]}}]}})});
  assert.equal(sent.status,200);await sent.body?.cancel();
  for(const name of ['issues.search','issues.export','occurrences.list'])assert.deepEqual([(await read(name,{q:'drawMap'})).total,(await read(name,{q:'withheld-local-value'})).total],[1,0],name);
 }finally{await app.stop();}
}
if(import.meta.main)await problemReport();
