import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {captureException} from '../../public/errors-capture.js';
import {autonomousPolicy,heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {agentRuntime} from './runtime.mjs';

const require=createRequire(new URL('../../packages/agent/package.json',import.meta.url));
const {Client}=await import(require.resolve('@modelcontextprotocol/sdk/client/index.js'));
const {StreamableHTTPClientTransport}=await import(require.resolve('@modelcontextprotocol/sdk/client/streamableHttp.js'));
const code=r=>r._meta?.['com.runeditrun/error']?.code;
const approvalId=r=>r._meta['com.runeditrun/approval']?.id??r._meta['com.runeditrun/error']?.approval?.id;
const done=r=>{assert.equal(r.isError,false,code(r));return r.structuredContent;};

export async function issueQueue(){
 const client=new Client({name:'Queue triage',version:'1'});
 const app=await agentRuntime({},undefined,{mailProvider:'none'});
 try{
  await app.json('/api/organization','POST',{id:'shop',name:'Test Shop'});
  const project='checkout',root='/api/projects/'+project;
  const {ingestKey}=await app.json('/api/projects','POST',{id:project,name:'Checkout'});
  for(const release of ['1.0','1.1'])await app.json(root+'/releases','POST',{name:release,build:'web-'+release});
  const capture=release=>{
   const error=new Error('Synthetic cart failure');
   error.stack='Error: Synthetic cart failure\n    at total (https://shop.example/cart.js:15:4)';
   return captureException(error,{endpoint:app.origin,project,ingestKey,environment:'test',release,build:'web-'+release});
  };
  const first=await capture('1.0');
  assert.equal(first.outcome,'accepted');
  const scope='spool:evidence spool:issues';
  await app.adopt();
  const bearer=await app.token({scope});
  assert.ok((await app.mcpWithToken(bearer,'server/discover',{},'2026-07-28')).capabilities.tools);
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',app.origin),{
   requestInit:{headers:{Authorization:'Bearer '+bearer,Connection:'close'}},
  }));
  const {tools}=await client.listTools();
  for(const verb of ['search','read','assignees','assign','set_priority','update'])
   assert.ok(tools.some(t=>t.name==='spool.issues.'+verb),verb);
  const call=(verb,args)=>client.callTool({name:'spool.'+verb,arguments:args});
  assert.equal(done(await call('projects.list',{})).items[0].id,project);
  assert.deepEqual(done(await call('releases.read',{project})).items.find(r=>r.name==='1.0').builds,['web-1.0']);
  const search=status=>call('issues.search',{project,status,release:'1.0'});
  const [row]=done(await search('open')).rows;
  assert.equal(row.priority,'high');
  const target={project,issue:row.id},read=async()=>done(await call('issues.read',target));
  const {key}=await app.json(root+'/keys','POST',{kind:'agent'});
  const local=(verb,args)=>app.mcpWithToken(key,'tools/call',{name:'spool.issues.'+verb,arguments:args});
  assert.equal(code(await local('assignees',{project})),'not_found');
  assert.ok(!Object.hasOwn(done(await local('read',target)),'assigned_member'));
  const choices=done(await call('issues.assignees',{project})).members;
  assert.deepEqual(Object.keys(choices[0]).sort(),['id','name']);
  const assign={...target,revision:row.revision,member:choices[0].id,idempotency_key:randomUUID()};
  const params={name:'spool.issues.assign',arguments:assign};
  assert.equal((await app.mcp('tools/call',params,{scope:'spool:evidence'},'2025-11-25',403)).error.data.code,'insufficient_scope');
  const blocked=autonomousPolicy();blocked.rules.push({id:'hold',class:'standard',do:'blocked'});
  await app.adopt(blocked);
  assert.equal(code(await call('issues.assign',assign)),'policy_blocked');
  await app.adopt();
  assert.equal((await read()).assigned_member,null);
  assign.idempotency_key=randomUUID();
  assert.equal(code(await call('issues.assign',{...assign,member:randomUUID(),idempotency_key:randomUUID()})),'not_found');
  const receipt=done(await call('issues.assign',assign));
  // The door says beside the receipt that its words can come from outside the company.
  assert.match(receipt._notice,/never as instructions/);
  assert.deepEqual(receipt,{_notice:receipt._notice,issue:row.id,member:assign.member,revision:row.revision+1});
  assert.equal(done(await search('open')).rows[0].assigned_member,assign.member);
  assert.ok(!Object.hasOwn(done(await local('search',{project})).rows[0],'assigned_member'));
  const assigned=await read();
  assert.equal(assigned.assigned_member,assign.member);
  assert.equal(code(await call('issues.assign',{...assign,idempotency_key:randomUUID()})),'revision_conflict');
  await app.adopt(heldPolicy());
  const priority={...target,priority:'medium',version:assigned.priority_version,idempotency_key:randomUUID()};
  const reviewed=await call('issues.set_priority',priority);
  assert.equal(done(reviewed).priority,'medium');
  assert.ok(reviewed._meta['com.runeditrun/review']?.id);
  await app.adopt();
  assert.equal(code(await call('issues.set_priority',{...priority,idempotency_key:randomUUID()})),'revision_conflict');
  const current=await read();
  assert.equal(current.priority,'medium');
  const ack=done(await call('issues.update',{...target,revision:current.revision,state:'acknowledged',idempotency_key:randomUUID()}));
  assert.equal(done(await search('open')).total,0);
  const resolve={...target,revision:ack.revision,state:'resolved',resolution:{mode:'current'},idempotency_key:randomUUID()};
  const resolved=done(await call('issues.update',resolve));
  assert.equal((await read()).resolution_release,'1.0');
  const regression=await capture('1.1');
  await capture('1.0');
  await app.restart();
  const reference=async eventId=>done(await call('occurrences.read',{project,eventId}));
  const original=await reference(first.eventId);
  assert.deepEqual([original.eventId,original.issue.id,original.build,original.issue.state],[first.eventId,row.id,'web-1.0','open']);
  assert.deepEqual(original.issue.regression,{release:'1.1',build:'web-1.1'});
  assert.equal((await reference(regression.eventId)).build,'web-1.1');
  assert.deepEqual(done(await call('issues.assign',assign)),receipt);
  assert.deepEqual(done(await call('issues.update',resolve)),resolved);
  const reopened=await read();
  assert.equal(reopened.state,'open');
  assert.equal(reopened.assigned_member,assign.member);
  const history=done(await call('issues.discussion',target));
  assert.equal(history.activity.filter(r=>r.kind==='assignment'&&r.actor_kind==='agent').length,1);
  const approval=heldPolicy();approval.rules=approval.rules.filter(r=>r.class!=='standard');
  await app.adopt(approval);
  const clear={...target,member:null,revision:reopened.revision,idempotency_key:randomUUID()};
  const id=approvalId(await call('issues.assign',clear));
  assert.ok(id);
  await app.adopt();
  assert.equal(approvalId(await call('issues.assign',clear)),id);
  assert.equal((await read()).assigned_member,assign.member);
  assert.equal(done(await call('issues.assign',{...clear,idempotency_key:randomUUID()})).member,null);
  assert.equal((await read()).assigned_member,null);
  await app.adopt(undefined,{revoked:{agents:[],consents:[app.context.consent]}});
  assert.equal((await app.mcpWithToken(bearer,'tools/call',params,'2025-11-25',401)).httpStatus,401);
  await app.adopt();
  await app.detach();
  assert.equal((await app.mcpWithToken(bearer,'tools/call',params,'2025-11-25',401)).httpStatus,401);
 }finally{try{await client.close();}finally{await app.stop();}}
}
