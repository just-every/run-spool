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
  await app.json('/api/projects','POST',{id:project,name:'Checkout'});
  await app.json('/api/projects','POST',{id:neighbor,name:'Billing'});
  await app.adopt();
  const endpoint = '/api/rer/agent-grants', iat = Math.floor(Date.now()/1000);
  const scopes = ['spool:evidence','spool:issues','spool:propose'];
  const request = await signJws(pair.privateKey,kid,'rer-agent-installer-grant+jwt',{
   v:1, aud:app.canonicalOrigin+endpoint, job:'issue-triage', scope:scopes.join(' '),
   agent:{id:'errors-specialist',name:'Errors specialist'}, iat, exp:iat+60, jti:randomUUID(), expires_in:3600,
  });
  const issued = await fetch(app.origin+endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({request})});
  assert.equal(issued.status,201,'the signed installer can issue its project credential');
  const {grant} = await issued.json();
  const call = (name,args,status=200) => app.mcpWithToken(grant.token,'tools/call',{name,arguments:args},'2025-11-25',status);
  const listing = await call('spool.credentials.list',{project});
  assert.deepEqual(listing.structuredContent.items,[grant.credential]);
  assert.equal(grant.credential.projectId,project);
  assert.equal(grant.credential.issuerId,grant.sponsor.id);
  assert.deepEqual(grant.credential.scopes,scopes);
  const foreign = await call('spool.issues.list',{project:neighbor});
  assert.equal(foreign._meta?.['com.runeditrun/error']?.code,'not_found');
  await app.json('/api/projects/'+project+'/keys/'+encodeURIComponent(grant.credential.hash),'DELETE');
  assert.equal((await call('spool.issues.list',{project},401)).httpStatus,401);
 } finally {
  await app.stop();
 }
}
