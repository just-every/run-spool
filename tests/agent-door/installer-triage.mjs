import assert from 'node:assert/strict';
import {randomUUID, webcrypto} from 'node:crypto';
import pkg from '../../package.json' with {type:'json'};
import {signJws} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {agentRuntime} from './runtime.mjs';

// A project selected in the deployment is the only one this signed installer can triage.
export async function installerTriage() {
 const pair = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const kid = randomUUID(), project = 'checkout', neighbor = 'billing';
 const publicKey = await webcrypto.subtle.exportKey('jwk',pair.publicKey);
 const app = await agentRuntime({
  RER_AGENT_INSTALLER_KEYS:JSON.stringify({[kid]:publicKey}), SPOOL_INSTALLER_PROJECT_ID:project,
  RER_DEPLOY_SOURCE:'a'.repeat(40), RER_DEPLOY_VERSION:pkg.version,
 },undefined,{mailProvider:'none'});
 try {
  await app.json('/api/organization','POST',{id:'example',name:'Example Shop'});
  const eventId=randomUUID();
  async function capture(id,name,build){
   const {ingestKey}=await app.json('/api/projects','POST',{id,name});
   await app.json('/api/projects/'+id+'/releases','POST',{name:'1.0',build});
   return app.json('/api/ingest/'+id,'POST',{version:1,eventId,release:'1.0',build,environment:'test',
    type:'Error',message:'Test',frames:[{file:'https://shop.example/cart.js',line:12,column:4,function:'cart'}],breadcrumbs:[]},
    {Authorization:'Bearer '+ingestKey,Cookie:''});
  }
  const captured=await capture(project,'Checkout','client-42'),other=await capture(neighbor,'Billing','client-51');
  assert.notEqual(captured.issue,other.issue);
  await app.adopt();
  const endpoint = '/api/rer/agent-grants', iat = Math.floor(Date.now()/1000);
  const scopes = ['spool:evidence','spool:issues','spool:propose'];
  const sign = expires_in => signJws(pair.privateKey,kid,'rer-agent-installer-grant+jwt',{
   v:1, aud:app.canonicalOrigin+endpoint, job:'issue-triage', scope:scopes.join(' '),
   agent:{id:'errors-specialist',name:'Errors specialist'}, iat, exp:iat+60, jti:randomUUID(), expires_in,
  });
  const issueGrant = request => fetch(app.origin+endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({request})});
  const request=await sign(3600),issued=await issueGrant(request);
  assert.equal(issued.status,201,'the signed installer can issue its project credential');
  const {grant:previous} = await issued.json();
  const duplicate=await issueGrant(request);
  assert.equal(duplicate.status,409);await duplicate.body.cancel();
  const first=await app.mcpWithToken(previous.token,'tools/call',{name:'spool.credentials.list',arguments:{project}});
  const dated=credential=>({...credential,createdAt_iso:new Date(credential.createdAt).toISOString(),expiresAt_iso:new Date(credential.expiresAt).toISOString()});
  assert.deepEqual(first.structuredContent.items,[dated(previous.credential)]);
  const rotated=await issueGrant(await sign(7*86400));
  assert.equal(rotated.status,201);
  const {grant}=await rotated.json();
  assert.equal(grant.credential.expiresAt-grant.credential.createdAt,7*86400*1000);
  assert.notEqual(previous.id,grant.id);
  assert.equal((await app.mcpWithToken(previous.token,'tools/list',{},'2025-11-25',401)).httpStatus,401);
  const call = (name,args,status=200) => app.mcpWithToken(grant.token,'tools/call',{name,arguments:args},'2025-11-25',status);
  const listing = await call('spool.credentials.list',{project});
  assert.deepEqual(listing.structuredContent.items,[dated(grant.credential)]);
  assert.equal(grant.credential.projectId,project);
  assert.equal(grant.credential.issuerId,grant.sponsor.id);
  assert.deepEqual(grant.credential.scopes,scopes);
  const foreign = await call('spool.issues.list',{project:neighbor});
  assert.equal(foreign._meta?.['com.runeditrun/error']?.code,'not_found');
  const window={project,release:'1.0',from:0,to:Date.now()+1};
  const impact=(await call('spool.affected.read',window)).structuredContent;
  assert.deepEqual(impact.issues.map(i=>[i.id,i.events,i.affectedUsers,i.unattributed]),[[captured.issue,1,null,1]]);
  const outside=await call('spool.affected.read',{...window,project:neighbor});
  assert.equal(outside._meta['com.runeditrun/error'].code,'not_found');
  const peers=await call('spool.issues.assignees',{project:neighbor});
  assert.equal(peers._meta['com.runeditrun/error'].code,'not_found');
  const {members}=(await call('spool.issues.assignees',{project})).structuredContent;
  const target={project,issue:captured.issue};
  const row=(await call('spool.issues.read',target)).structuredContent;
  const assign={...target,revision:row.revision,member:members[0].id,idempotency_key:randomUUID()};
  const denied=await call('spool.issues.assign',{...assign,project:neighbor,issue:other.issue,idempotency_key:randomUUID()});
  assert.equal(denied._meta['com.runeditrun/error'].code,'not_found');
  const hidden=await call('spool.occurrences.read',{project:neighbor,eventId});
  assert.equal(hidden._meta['com.runeditrun/error'].code,'not_found');
  const receipt=(await call('spool.issues.assign',assign)).structuredContent;
  assert.equal(receipt.member,assign.member);
  const priority=await call('spool.issues.set_priority',{...target,version:row.priority_version,priority:'low',idempotency_key:randomUUID()});
  assert.equal(priority.structuredContent.priority,'low');
  assert.equal((await call('spool.issues.read',target)).structuredContent.assigned_member,assign.member);
  assert.equal((await call('spool.occurrences.read',{project,eventId})).structuredContent.build,'client-42');
  await app.json('/api/projects/'+project+'/keys/'+encodeURIComponent(grant.credential.hash),'DELETE');
  assert.equal((await call('spool.issues.list',{project},401)).httpStatus,401);
  assert.equal((await call('spool.affected.read',window,401)).httpStatus,401);
  assert.equal((await call('spool.issues.assign',assign,401)).httpStatus,401);
 } finally {
  await app.stop();
 }
}
