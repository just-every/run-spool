import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {agentRuntime} from './runtime.mjs';

export async function accessApproval(){
 const app=await agentRuntime();
 try{await accessJourney(app);}finally{await app.stop();}
}

/** Whoever approves a change of access reads the person, the projects by name, and what is gained and lost. */
async function accessJourney(app){
 await app.json('/api/organization','POST',{name:'Harbour Goods'});
 for(const [id,name] of [['shop-web','Shop website'],['ledger','Ledger'],['stock','Stock service'],['old-shop','Shop website'],['mail','Mail sender']])await app.json('/api/projects','POST',{id,name});
 const email=['morgan','spool.test'].join('@');
 const {id}=await app.json('/api/organization/invites','POST',{email,name:'Morgan Vale',role:'member',grants:[{project:'shop-web',role:'member'},{project:'ledger',role:'member'},{project:'mail',role:'member'}]});
 const person=async()=>{const all=await app.json('/api/organization');return {...all.members.find(row=>row.id===id),grants:all.grants.filter(row=>row.member===id).map(({project,role})=>({project,role})).sort((a,b)=>a.project<b.project?-1:1)};};
 await app.adopt(heldPolicy());
 const ask=async(role,grants)=>{
  const answer=await app.call('spool.access.update',{id:email,version:(await person()).version,role,grants,idempotency_key:randomUUID()});
  const reference=answer._meta['com.runeditrun/error']?.approval??answer._meta['com.runeditrun/approval'];assert.ok(reference?.id,'A change of access waits for a person');
  return (await app.json('/agents/api/approvals/'+reference.id)).approval;
 };
 const approve=async approval=>(await app.json(`/agents/api/approvals/${approval.id}/approve`,'POST',{revision:approval.revision,summary_sha256:approval.summary_sha256})).approval;

 const grants=[{project:'ledger',role:'read-only'},{project:'mail',role:'member'},{project:'old-shop',role:'maintainer'},{project:'stock',role:'maintainer'}];
 const change=await ask('member',grants);
 assert.deepEqual({target:change.summary.target,role:change.summary.role,items:change.summary.items},{target:{id,name:'Morgan Vale',email},role:'Member, as before',items:[
  'Adds Shop website (old-shop) as Maintainer','Adds Stock service as Maintainer','Changes Ledger from Member to Read only','Takes away Shop website (shop-web) (Member)','Keeps Mail sender (Member)']});
 const page=await(await app.request('/agents/approvals/'+change.id)).text();
 for(const text of ['Morgan Vale',email,'Adds Stock service as Maintainer','Takes away Shop website (shop-web) (Member)'])assert.ok(page.includes(text),'The approval page shows '+text);
 assert.equal((await approve(change)).state,'executed');
 assert.deepEqual((await person()).grants,grants,'What was shown is what happens');

 const promoted=await ask('admin',[]);
 assert.equal(promoted.summary.role,'Admin, until now Member');
 assert.equal(promoted.summary.items[0],'Adds every project, now and later: an admin opens them all');
 assert.equal((await approve(promoted)).state,'executed');
 const demoted=await ask('member',[{project:'mail',role:'member'}]);
 assert.deepEqual([demoted.summary.role,demoted.summary.items],['Member, until now Admin',['Takes away every project not named here: only an admin opens them all','Adds Mail sender as Member']]);
 console.log('PROBE access approval: grants added, changed and removed, and an admin made and unmade -> the approval names the person, the projects and the difference, and does just that');
}
