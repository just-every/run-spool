import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolated,captured,done,error} from './delegation-fixture.mjs';

await isolated(async(app,github)=>{
 const shop=await captured(app,'capacity-shop'),other=await captured(app,'independent-shop');
 const {create,root,list,read,advance,act}=shop;
 const proposal=done(await create());
 const delegate=async workflow=>{
  const offer=(await shop.get(workflow.id)).delegationOffer;
  return app.json(root+'/'+workflow.id+'/delegate','POST',{revision:workflow.revision,confirmation:offer.confirmation,untilWithdrawn:true});
 };
 const grant=await delegate(proposal);
 const proof=(await read(proposal.id)).proofReference;
 // Pause the inert edge after a successful branch creation, before the next
 // send. The real Worker and the human withdrawal share the persisted store.
 let crossed,release;
 const waiting=new Promise(resolve=>{crossed=resolve;});
 const hold=new Promise(resolve=>{release=resolve;});
 github.intercept=async(request,response)=>{
  if(request.url.endsWith('/git/refs')){crossed();await hold;}
  return response;
 };
 const request=advance(proposal.id,proof);
 await Promise.race([waiting,request.then(()=>{throw Error('Branch was not sent');})]);
 try {
  await app.json(root+'/delegations/'+grant.id+'/withdraw','POST',{});
 }finally{release();}
 assert.ok(error(await request));
 github.intercept=null;
 assert.equal(github.live(),0);
 assert.equal(github.state.files.size,0);
 assert.equal(github.state.pulls.length,0);
 assert.equal(github.requests.at(-1).method,'DELETE');
 const interrupted=await read(proposal.id);
 assert.ok(interrupted.states.branch);
 assert.equal(interrupted.proofReference,null);
 assert.equal(interrupted.receipts.at(-2).outcome,'refused');
 assert.equal(interrupted.receipts.at(-1).step,'revoke_token');
 await delegate(interrupted);
 const renewed=(await read(proposal.id)).proofReference;
 assert.notEqual(renewed,proof);
 assert.equal(error(await advance(proposal.id,proof)).code,'native_proof_required');
 // Different operation keys cannot both dispatch a single proposal.
 const concurrent=await Promise.all([advance(proposal.id,renewed),advance(proposal.id,renewed)]);
 assert.equal(concurrent.filter(a=>!a.isError).length,1);
 assert.equal(github.requests.filter(r=>r.path.endsWith('/git/refs')).length,1);
 assert.equal(github.state.pulls.length,1);
 const draft=await read(proposal.id);
 assert.ok(draft.states.pullRequest);
 const exact=await act(draft,'approve');
 github.merge(draft.states.pullRequest.number);
 // Losing the cleanup acknowledgement after the merge cannot free a slot.
 github.intercept=async(request,response)=>request.method==='DELETE'?new Response(null,{status:503}):response;
 const failed=await app.request(root+'/'+draft.id+'/advance','POST',{revision:exact.revision});
 assert.equal(failed.status,502);
 await failed.body?.cancel();
 github.intercept=null;
 const merged=await read(proposal.id);
 assert.ok(merged.states.merged);
 assert.equal(merged.activity,'uncertain');
 for(let i=0;i<8;i++)done(await create());
 assert.equal((await list()).capacity.active,9);
 const inserts=await Promise.all([1,2].map(()=>app.request(root,'POST',shop.input)));
 assert.deepEqual(inserts.map(r=>r.status).sort(),[201,409]);
 for(const r of inserts)await r.body?.cancel();
 assert.equal(error(await create()).code,'fix_workflow_budget');
 assert.equal((await list()).capacity.active,10);
 assert.equal(done(await other.create()).proofReference,null);
 assert.equal((await other.list()).capacity.active,1);
 await app.schedule(Date.now());
 const attention=(await app.json(shop.path+'/follow-up')).rows.find(r=>r.source_id===draft.id);
 const reconcile=shop.path+'/follow-up/'+attention.id+'/reconcile';
 const calls=await Promise.all([1,2].map(()=>app.request(reconcile,'POST',{revision:attention.revision,state:'accepted',evidence:'revocation_confirmed'})));
 assert.deepEqual(calls.map(r=>r.status).sort(),[200,409]);
 for(const r of calls)await r.body?.cancel();
 assert.equal((await list()).capacity.active,9);
 // A later lost acknowledgement must reopen the same follow-up, even if
 // the previous one is already resolved and the HTTP response was a 4xx.
 github.intercept=async(request,response)=>request.method==='DELETE'?new Response(null,{status:403}):response;
 const again=await app.request(root+'/'+draft.id+'/advance','POST',{revision:merged.revision});
 assert.equal(again.status,502);
 await again.body?.cancel();
 github.intercept=null;
 const reopened=await read(proposal.id);
 assert.equal(reopened.activity,'uncertain');
 assert.equal((await list()).capacity.active,10);
 await app.schedule(Date.now()+1000);
 const second=(await app.json(shop.path+'/follow-up')).rows.find(r=>r.source_id===draft.id);
 assert.equal(second.id,attention.id);
 assert.equal(second.state,'uncertain');
 assert.ok(second.revision>attention.revision);
 await app.json(reconcile,'POST',{revision:second.revision,state:'accepted',evidence:'revocation_rechecked'});
 assert.equal((await list()).capacity.active,9);
 const key=randomUUID(),replacement=done(await create({idempotency_key:key}));
 assert.deepEqual(done(await create({idempotency_key:key})),replacement);
 assert.equal((await list()).capacity.active,10);
 const count=github.requests.length;
 const full=await app.request(root+'/'+draft.id+'/advance','POST',{revision:reopened.revision});
 assert.equal(full.status,409);
 assert.equal((await full.json()).code,'fix_workflow_budget');
 assert.equal(github.requests.length,count);
 console.log('In-flight withdrawal, cleanup, concurrent advances, uncertain merged work, 9→10 race, duplicate reconcile and independent budgets passed.');
 await app.adopt(undefined,{revoked:{consents:[app.context.consent],agents:[]}});
 const refused=async()=>app.mcp('tools/call',{name:'spool.fixes.advance',arguments:{project:shop.project,id:replacement.id,idempotency_key:randomUUID()},_meta:{'com.runeditrun/native-proof':renewed}},{},'2025-11-25',401);
 assert.equal((await refused()).httpStatus,401);
 await app.adopt();
 assert.equal((await read(replacement.id)).proofReference,renewed);
 await app.detach();
 assert.equal((await refused()).httpStatus,401);
 assert.equal(github.requests.length,count);
});
