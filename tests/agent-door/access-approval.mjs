import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {agentRuntime} from './runtime.mjs';

export async function accessApproval(){
 const app=await agentRuntime();
 try{await accessJourney(app);}finally{await app.stop();}
}

/** A linked company's first question reaches the owner, who answers it after a signed Open and lets an own agent in with a key. */
export async function firstYesAndOwnAgent(){
 const app=await agentRuntime({},undefined,{proveOwner:false});
 try{
  const code=answer=>answer.error?.data?.code??answer._meta?.['com.runeditrun/error']?.code,project='shop-web';
  await app.json('/api/organization','POST',{name:'Harbour Goods'});
  const {ingestKey}=await app.json('/api/projects','POST',{id:project,name:'Shop website'});
  await app.json(`/api/projects/${project}/releases`,'POST',{name:'1.0.0',build:'web'});
  await app.json('/api/ingest/'+project,'POST',{version:1,eventId:randomUUID(),release:'1.0.0',build:'web',environment:'production',type:'TypeError',message:'No cart',frames:[{file:'cart.js',line:4,column:2,function:'total'}],breadcrumbs:[]},{Cookie:'',Authorization:'Bearer '+ingestKey});
  const issue=(await app.json(`/api/projects/${project}/issues`))[0];
  const asks={schema:'rer-agent-policy/1',catalogue:'rer-agent-classes/1',rules:[{id:'ask',class:'*',do:'approval',approver:['role:owner'],wait:'P7D'}],spend:{none:true}};
  const triage=async(send,state)=>{const {revision}=(await app.json(`/api/projects/${project}/issues`))[0];return send('spool.issues.update',{project,issue:issue.id,state,revision,idempotency_key:randomUUID()});};
  await app.adopt(asks);

  const held=await triage(app.call,'acknowledged'),wait=held._meta['com.runeditrun/error'];
  assert.equal(wait.code,'approval_required');
  assert.ok(wait.business_request,'the agent can bring the question to the owner’s Business');
  assert.ok(JSON.stringify(wait.business_request).includes(wait.approval.id),'and it names the waiting request');
  const approval=async headers=>(await app.json('/agents/api/approvals/'+wait.approval.id,'GET',undefined,headers)).approval;
  const yes=async(headers={})=>{const {revision,summary_sha256}=await approval(headers);return app.request(`/agents/api/approvals/${wait.approval.id}/approve`,'POST',{revision,summary_sha256},headers);};
  const early=await yes(),refused=await early.json();assert.deepEqual([early.status,refused.code],[403,'person_proof_required'],'the installation claim reads and does not decide');  assert.equal((await app.openFromBusiness({sub:randomUUID()})).status===303,false,'an Open of somebody else proves nobody');
  const opened=await app.openFromBusiness();assert.equal(opened.status,303);
  const owner={Cookie:opened.cookie};
  const said=await yes(owner);assert.equal(said.status,200);assert.equal((await said.json()).approval.state,'executed','the owner’s first yes needs no mail');
  assert.equal((await app.json(`/api/projects/${project}/issues`))[0].state,'acknowledged');
  const pause=(paused,headers)=>app.request('/agents/api/pause','POST',{paused},headers);
  assert.deepEqual([(await pause(true)).status,(await pause(false)).status,(await pause(false,owner)).status],[200,403,200],'the installation claim pauses and does not resume');

  const make=(name,access,headers)=>app.request('/agents/api/keys','POST',{name,access,days:7},headers);
  assert.equal((await make('Early','look')).status,403,'letting an agent in is a decision');
  const look=(await (await make('Reader','look',owner)).json()).key,work=(await (await make('Helper','work',owner)).json()).key;
  assert.match(look.token,/^rerk_[0-9a-f]{64}$/);
  for(const path of ['/agents/api/keys','/agents/keys'])assert.ok(!(await (await app.request(path,'GET',undefined,owner)).text()).includes(look.token),'a key is shown once');
  const using=(key,status=200)=>(name,args={})=>app.mcpWithToken(key,'tools/call',{name,arguments:args},'2025-11-25',status);
  assert.deepEqual((await app.mcpWithToken(look.token,'tools/list')).tools.filter(tool=>!tool.annotations.readOnlyHint).map(tool=>tool.name),[],'a look key offers no tool that writes');
  assert.equal((await triage(using(look.token,403),'open')).httpStatus,403,'a look key cannot write');
  assert.equal(code(await triage(using(work.token),'open')),'approval_required','a work key asks where the policy asks');
  await app.adopt();
  assert.equal((await using(look.token)('spool.issues.list',{project})).structuredContent?.items.length,1,'a look key reads');
  assert.ok(!(await triage(using(work.token),'open')).isError,'and acts where the policy lets it');
  assert.equal((await app.json(`/api/projects/${project}/issues`))[0].state,'open');
  assert.equal((await pause(true,owner)).status,200);
  assert.equal(code(await triage(using(work.token),'acknowledged')),'agents_paused','Pause stops an own key');
  assert.equal((await pause(false,owner)).status,200);
  assert.ok((await app.request(`/agents/api/agents/${encodeURIComponent(work.agent)}/revoke`,'POST',{},owner)).ok);
  assert.equal((await using(work.token,401)('spool.issues.list',{project})).httpStatus,401,'Stop ends the key at its next call');
  assert.equal((await using('rerk_'+'0'.repeat(64),401)('spool.issues.list',{project})).httpStatus,401,'a made-up key is nobody');

  const switched=async()=>(await (await app.request('/agents','GET',undefined,owner)).text()).match(/data-imports="(\w+)"/)?.[1];
  const bring=async()=>{const answer=await app.request('/api/rer/import/plan','POST',{uploadId:randomUUID()},{Cookie:'',Authorization:'Bearer '+await app.token({scope:'spool:import'}),'X-Import-Source':'sentry-org:harbour'});return [answer.status,(await answer.json()).error];};
  assert.deepEqual([await switched(),await bring()],['open',[404,'upload_not_found']],'the link opens imports');
  await app.json('/agents/api/imports/off','POST',{},owner);
  assert.deepEqual([await switched(),await bring()],['off',[403,'imports_closed']],'the owner turns them off');
  await app.json('/agents/api/imports/on','POST',{},owner);
  assert.deepEqual([await switched(),await bring()],['open',[404,'upload_not_found']],'and on again');
  console.log('PROBE first yes and own agent: held call -> business_request -> signed Open -> yes without mail; look key reads only, work key acts, asks, pauses and stops; imports open, off, open');
 }finally{await app.stop();}
}

/** Whoever approves a change of access reads the person, the projects by name, and what is gained and lost. */
async function accessJourney(app){
 await app.json('/api/organization','POST',{name:'Harbour Goods'});
 for(const [id,name] of [['shop-web','Shop website'],['ledger','Ledger'],['stock','Stock service'],['old-shop','Shop website'],['mail','Mail sender']])await app.json('/api/projects','POST',{id,name});
 const email=['morgan','spool.test'].join('@');
 const invitation={email,name:'Morgan Vale',role:'member',grants:[{project:'shop-web',role:'member'},{project:'ledger',role:'member'},{project:'mail',role:'member'}]};
 // The mail leaves before the member is saved. When the saving fails, inviting again saves the member and mails nobody twice.
 await app.DB.prepare("CREATE TRIGGER synthetic_member_unsaved BEFORE INSERT ON spool_members BEGIN SELECT RAISE(ABORT,'synthetic record failure'); END").run();
 const unsaved=await app.request('/api/organization/invites','POST',invitation);assert.equal(unsaved.status,503);assert.equal((await unsaved.json()).uncertain,true);
 await app.DB.prepare('DROP TRIGGER synthetic_member_unsaved').run();
 const {id}=await app.json('/api/organization/invites','POST',invitation);
 assert.equal((await app.mail()).filter(row=>row.to?.includes(email)).length,1);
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
