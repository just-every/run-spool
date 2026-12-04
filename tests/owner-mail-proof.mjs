import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mailProofSignature,MAIL_PROOF_PATH,MAIL_PROOF_PROTOCOL} from '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs';
import {admissionRuntime} from './admission-runtime.mjs';
import {authBindings,testOwner,testSetupToken} from './auth.mjs';
import {archive,restore} from './owner-erasure/helpers.mjs';

// The managed owner-mail check that rer smoke signs, against the emitted Worker. Only the relay is a
// network double: it records each message and delivers none. A restore must not leave the destination
// approved to mail its owner: the owner confirms a fresh link first.
const fingerprint='f'.repeat(64),versionId=randomUUID(),relay='https://relay.example.test/api/managed-mail/send',ip={'CF-Connecting-IP':'192.0.2.1'};
async function installation() {
 const sent=[];
 const app=await admissionRuntime({MAIL_RECIPIENTS:'owner',MAIL_FROM:'noreply@relay.example.test',MAIL_RELAY_URL:relay,
  RER_DEPLOY_FINGERPRINT:fingerprint,RER_VERSION:{id:versionId,tag:'',timestamp:''}},
  {hostedMail:true,mailProvider:'rer',networkEdge:async request=>{
   assert.equal(request.url,relay);sent.push(await request.json());
   return Response.json({accepted:true,messageId:`<synthetic-${sent.length}@relay.example.test>`},{status:202});}});
 try {
  const claimed=await app.call('/auth/bootstrap',{token:testSetupToken,displayName:'Spool owner'},ip);
  assert.equal(claimed.status,303);app.cookie=claimed.headers.get('set-cookie').split(';')[0];
  app.request=path=>app.call(path,undefined,{Cookie:app.cookie});
 } catch (error) {await app.close();throw error}
 const proof=async()=>{
  const nonce=randomBytes(32).toString('base64url'),expiresAt=Date.now()+30_000,before=sent.length;
  const signature=await mailProofSignature(authBindings(app.origin).SESSION_SECRET,{origin:'https://spool.example',fingerprint,versionId,nonce,expiresAt});
  const response=await app.call(MAIL_PROOF_PATH,{nonce,expiresAt,signature},{'rer-mail-proof':MAIL_PROOF_PROTOCOL});
  assert.equal(response.status,200);
  return {status:(await response.json()).status,recipients:sent.slice(before).map(message=>message.to)};
 };
 return {app,
  refused:async reason=>assert.deepEqual(await proof(),{status:'unverified',recipients:[]},reason),
  accepted:async reason=>assert.deepEqual(await proof(),{status:'accepted',recipients:[testOwner]},reason),
  async confirm() {
   const before=sent.length;assert.equal((await app.call('/auth/magic-link',{email:testOwner},ip)).status,202);
   for(let wait=0;wait<60&&sent.length===before;wait++)await new Promise(resolve=>setTimeout(resolve,100));
   const token=sent.at(-1)?.text?.match(/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/)?.[1];
   assert.ok(sent.length===before+1&&token&&sent.at(-1).to===testOwner,'one sign-in link reaches the owner through the recorder');
   const confirmed=await app.call('/auth/confirm',{token},ip);assert.equal(confirmed.status,303);
   app.cookie=confirmed.headers.get('set-cookie').split(';')[0];
  }};
}
const projects=async app=>(await (await app.request('/api/projects')).json()).map(project=>project.id);

const source=await installation();let saved;
try {
 assert.equal((await source.app.call('/api/projects',{id:'synthetic-restored',name:'Synthetic restored'},{Cookie:source.app.cookie})).status,201);
 saved=(await archive(source.app)).text;
} finally {await source.app.close()}

const target=await installation();
try {
 await target.refused('claiming with the setup token proves no mailbox');
 await target.confirm();
 await target.accepted('the owner confirmed an emailed link on this installation');
 const damaged=await restore(target.app,saved.replace('Synthetic restored','Synthetic tampered'));
 assert.ok(damaged.status>=400,'a damaged archive is refused');
 assert.deepEqual(await projects(target.app),[],'a refused restore brings nothing');
 await target.accepted('a refused restore leaves the installation as it was');
 assert.equal((await restore(target.app,saved)).status,200);
 assert.deepEqual(await projects(target.app),['synthetic-restored']);
 await target.refused('a restored installation mails its owner only after a fresh confirmation');
 await target.confirm();
 await target.accepted('the fresh confirmation restores the check');
 console.log('Owner mail proof passed: unverified after setup-token claim; accepted to the owner alone after an emailed link is confirmed; unchanged by a refused restore; unverified with no send after a restore until the owner confirms a fresh link.');
} finally {await target.app.close()}
