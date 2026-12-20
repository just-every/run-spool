import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort} from '../admission-runtime.mjs';
import {executionRuntime} from './runtime.mjs';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {isolated,captured,done} from './delegation-fixture.mjs';

const initialBuild=process.argv[2], current='dist/server/wrangler.json';
assert.ok(initialBuild,'Supply the pre-upgrade emitted Worker config');
const migration='0134_fix_delegation.sql';
await isolated(async(app,github)=>{
 const shop=await captured(app,'retained-shop');
 const {list,root,act,input}=shop;
 for(let i=0;i<10;i++){
  const proposed=await app.json(root,'POST',input);
  const opened=await act(proposed,'approve');
  github.merge(opened.states.pullRequest.number);
  const merged=await act(opened,'advance');
  assert.equal(merged.status,'merged');
 }
 const last=Math.max(...(await list()).workflows.map(w=>w.states.approved.expires));
 await wait(Math.max(0,last-Date.now()+100));
 const history=async()=> (await list()).workflows.filter(w=>w.states.merged).map(w=>{
  assert.equal(w.states.approved.expired,true);
  return {id:w.id,grant:w.grant,states:w.states,receipts:w.receipts};
 });
 const before=await history();
 assert.equal(before.length,10);
 const failed=await app.request(root,'POST',input);
 assert.equal(failed.status,409);
 assert.match((await failed.json()).error,/10 fix workflows/);
 console.log('Original Worker refused proposal 11 with 409 after 10 observed merges and actual grant expiry.');
 const originalArchive=await app.request('/api/archive');
 assert.equal(originalArchive.status,200);
 const bytes=await originalArchive.text();
 await app.applyImportMigration(migration);
 await app.restart(current);
 assert.deepEqual(await history(),before);
 assert.deepEqual((await list()).capacity,{active:0,limit:10});
 assert.deepEqual((await list()).delegations,[]);
 const proposal=done(await shop.create());
 assert.equal(proposal.status,'proposed');
 assert.equal(proposal.proofReference,null);
 const offer=(await shop.get(proposal.id)).delegationOffer;
 assert.ok(offer);
 const grant=await app.json(root+'/'+proposal.id+'/delegate','POST',{revision:proposal.revision,confirmation:offer.confirmation,untilWithdrawn:true});
 const proof=(await shop.read(proposal.id)).proofReference;
 assert.ok(proof);
 const exported=await app.request('/api/archive');
 assert.equal(exported.status,200);
 const snapshot=await exported.text();
 assert.ok(!snapshot.includes(proof),'the live grant reference stays out of private archives');
 await app.json(root+'/delegations/'+grant.id+'/withdraw','POST',{});
 const sent=github.requests.length;
 await app.restart(initialBuild);
 assert.deepEqual(await history(),before);
 assert.equal((await list()).workflows.length,11);
 assert.equal((await shop.advance(proposal.id,proof)).isError,true);
 await app.restart(current);
 assert.equal((await shop.read(proposal.id)).proofReference,null);
 assert.equal(github.requests.length,sent);
 assert.deepEqual(await history(),before);
 for(const archive of [bytes,snapshot]){
  const state=await mkdtemp(join(tmpdir(),'spool-draft-restore-'));
  let restored;
  try{
   restored=await executionRuntime(state,await freePort());
   await restored.json('/api/restore','POST',archive,{'X-Confirm-Restore':'yes'});
   const restoredList=await restored.json(root+'?issue='+shop.issue);
   assert.deepEqual(restoredList.delegations,[]);
   assert.equal(restoredList.capacity.active,0);
   const workflows=[...restoredList.workflows];
   if(restoredList.next)workflows.push(...(await restored.json(root+'?issue='+shop.issue+'&cursor='+restoredList.next)).workflows);
   assert.equal(workflows.length,archive===bytes?10:11);
   assert.ok(workflows.every(w=>w.historical&&!w.proofReference&&!w.delegationOffer));
   for(const row of before)assert.deepEqual(workflows.find(w=>w.id===row.id).receipts,row.receipts);
  }finally{await restored?.stop();await rm(state,{recursive:true,force:true});}
 }
 console.log('Both archive generations restored as inert history, with pagination and no live permission.');
 console.log('Upgraded retained D1 admitted the agent, preserved all receipts and held withdrawal through rollback and re-upgrade.');
},{initialBuild,deferImportMigrations:[migration]});
