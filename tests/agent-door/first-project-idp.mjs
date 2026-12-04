import assert from 'node:assert/strict';
import {randomBytes,randomUUID,webcrypto} from 'node:crypto';
import {signJws} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {hashToken} from '../../src/modules/operator-auth/crypto.mjs';
import {admissionRuntime} from '../admission-runtime.mjs';
import {authBindings,testOwner,testSetupToken} from '../auth.mjs';

export async function providerClaimFixture() {
 const issuer='https://auth.company.invalid',client='spool',kid=randomUUID(),sub=randomUUID();
 const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const publicKey={...await webcrypto.subtle.exportKey('jwk',pair.publicKey),kid,alg:'ES256',use:'sig'};
 async function networkEdge(request) {
  const url=new URL(request.url);
  assert.equal(url.origin,issuer);
  switch (url.pathname) {
   case '/.well-known/openid-configuration': return Response.json({
    issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',
    response_types_supported:['code'],id_token_signing_alg_values_supported:['ES256'],token_endpoint_auth_methods_supported:['private_key_jwt'],
    rer_interfaces:['oidc-provider@1.0.0'],
   });
   case '/.well-known/rer-provider': return Response.json({issuer,version:1,interface:'oidc-provider@1',initiate:issuer+'/initiate',redeem:issuer+'/redeem',deregister:issuer+'/deregister'});
   case '/jwks': return Response.json({keys:[publicKey]});
   case '/redeem': {
    const {client_assertion,interface:contract,origin,callback}=await request.json();
    const {sector_id}=JSON.parse(Buffer.from(client_assertion.split('.')[1],'base64url'));
    const now=Math.floor(Date.now()/1000);
    const grant=await signJws(pair.privateKey,kid,'JWT',{iss:issuer,aud:client,sub,iat:now,exp:now+120,jti:randomUUID(),
     email:testOwner,email_verified:true,email_verified_at:now,install_owner:{client_id:client,sector_id,subject:sub,email:testOwner}});
    return Response.json({issuer,interface:contract,sector_id,origin,callback,client_id:client,install_owner:grant});
   }
   default: throw Error('Unexpected provider fixture route');
  }
 }
 return {
  bindings: {IDENTITY_PROVIDER:issuer,INSTALLATION_KEY:randomBytes(32).toString('hex')},
  networkEdge,
  async link(app) {
   assert.equal((await app.call('/auth/dependencies/setup',{issuer,token:testSetupToken})).status,200);
   return app.call('/.well-known/rer-link/callback',{issuer,code:randomUUID()});
  },
 };
}

export async function providerProject(bindings,{invalidAnswers=false}={}) {
 const provider=await providerClaimFixture();
 const app=await admissionRuntime({...bindings,OWNER_NAME:'Cedar Lane Owner',...provider.bindings},{hostedMail:true,networkEdge:provider.networkEdge});
 try {
  const linked=await provider.link(app);
  if(invalidAnswers){
   assert.equal(linked.status,400);
   assert.ok(await app.DB.prepare('SELECT 1 FROM rer_dependency_pending').first(),'invalid project answers must preserve pending provider approval');
   assert.equal(await app.DB.prepare('SELECT 1 FROM rer_dependency_link').first(),null,'invalid project answers must not install a provider link');
   assert.equal(await app.DB.prepare('SELECT 1 FROM oa_bootstrap').first(),null);
   return;
  }
  const result=await linked.json();assert.equal(linked.status,200,result.error);assert.equal(result.linked,true);
  assert.equal((await (await app.call('/setup/state')).json()).state,'claimed');
  const owner=await app.DB.prepare("SELECT email,display_name FROM oa_operators WHERE role='owner'").first();
  assert.equal(owner.email,testOwner);assert.equal(owner.display_name,'Cedar Lane Owner');
  assert.equal((await app.DB.prepare('SELECT COUNT(*) AS n FROM projects').first()).n,1);
 } finally {await app.close();}
}

// An interrupted write can leave native admission complete. The same private
// local installer proof used by rer can resume without the newly signed-in owner.
export async function resumeProject(bindings) {
 const app=await admissionRuntime(bindings);
 try {
  await app.DB.prepare("CREATE TRIGGER interrupt_first_project BEFORE INSERT ON projects BEGIN SELECT RAISE(ABORT,'installer storage failure'); END").run();
  assert.equal((await app.call('/auth/bootstrap',{token:testSetupToken,displayName:'Cedar Lane Owner'})).status,503);
  await app.DB.prepare('DROP TRIGGER interrupt_first_project').run();
  assert.equal((await app.call('/auth/setup-complete',{})).status,403);
  assert.equal(await app.DB.prepare('SELECT 1 FROM projects').first(),null);
  const proof=await hashToken(authBindings(app.origin).SESSION_SECRET,'local-cli','sign-in');
  const result=await app.call('/auth/setup-complete',{}, {'x-rer-local-cli':proof});
  assert.equal(result.status,200);
  assert.equal((await app.DB.prepare('SELECT COUNT(*) AS n FROM projects').first()).n,1);
 } finally {await app.close();}
}
