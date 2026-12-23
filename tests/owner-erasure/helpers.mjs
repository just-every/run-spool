import { snapshotOrder } from '../snapshot-order.mjs';
export { assertAuditAppendOnly } from '../audit-state.mjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign, createHash } from 'node:crypto';
import {canonical} from '../../src/modules/agent-door/conformance/crypto.mjs';
import { admissionRuntime } from '../admission-runtime.mjs';
import { signIn, testOwner } from '../auth.mjs';

export async function runtime(extra={},options={}) {
 const issuer='https://owner-erasure-issuer.test',installationId=randomUUID();
 const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const keys={erasure:publicKey.export({format:'jwk'})};
 const app=await admissionRuntime({RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId,RER_OWNER_CLAIM_APP_ORIGIN:'https://spool.example',RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify(keys),RER_BUSINESS_TRUST:JSON.stringify({v:1,issuer,audience:'https://spool.example',subject:installationId,email:testOwner,keys}),...extra},{hostedMail:true,...options});
 try {
  const now=Math.floor(Date.now()/1000),encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const body=encode({alg:'ES256',typ:'rer-owner-claim+jwt',kid:'erasure'})+'.'+encode({v:1,iss:issuer,aud:'https://spool.example',installationId,email:testOwner,jti:randomUUID(),iat:now,exp:now+240});
  const token=body+'.'+sign('sha256',Buffer.from(body),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  assert.equal((await app.call('/auth/owner-claim',{token,displayName:'Test owner'})).status,303);
  app.cookie=await nativeSignIn(app,testOwner);
  app.request=(path,value,headers={},method)=>app.call(path,value,{Cookie:app.cookie,...headers},method);
  app.json=async(path,value,status=200,headers={})=>{const response=await app.request(path,value,headers);const data=await response.json();assert.equal(response.status,status,`${path}: ${JSON.stringify(data)}`);return data;};
  // These legacy native fixtures exercise retained live project-agent keys.
  // The fixture company explicitly chooses policy with its per-run signer.
  const document={schema:'rer-agent-policy/1',catalogue:'rer-agent-classes/1',rules:[{id:'fixture-company-choice',class:'*',do:'autonomous'}],spend:{none:true}};
  const signed=(typ,payload)=>{const input=encode({alg:'ES256',typ,kid:'erasure'})+'.'+encode(payload);return input+'.'+sign('sha256',Buffer.from(input),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');};
  const revision_signature=signed('rer-agent-policy-revision+jwt',{business:'fixture-company',revision:1,document_sha256:createHash('sha256').update(canonical(document)).digest('hex')});
  const policy=signed('rer-agent-policy+jwt',{v:1,iss:issuer,aud:'https://spool.example',sub:installationId,business:'fixture-company',seq:1,revision:1,paused:false,catalogue:'rer-agent-classes/1',document,revision_signature,iat:now,exp:now+300});
  // A Business delivers its settings first; a policy for an unlinked installation is refused.
  const settings=signed('rer-business-settings+jwt',{v:1,iss:issuer,aud:'https://spool.example',sub:installationId,business:'fixture-company',email:testOwner,owner_id:randomUUID(),jti:randomUUID(),iat:now,exp:now+300,rev:1,values:{display_name:'Spool'},logo:null,team:null});
  await app.json('/api/rer/business-settings',{settings});
  await app.json('/api/rer/agent-policy',{policy});
  return app;
 }catch(error){await app.close();throw error;}
}
async function nativeSignIn(app,email){
 assert.equal((await app.call('/auth/magic-link',{email})).status,202);
 return confirmLatest(app,email);
}
export async function confirmLatest(app,email,cookie) {
 const rows=(await app.DB.prepare('SELECT message FROM rer_mail_development_outbox ORDER BY sequence DESC').all()).results;
 const message=rows.map(row=>JSON.parse(row.message)).find(message=>message.to.includes(email));
 assert.ok(message,'ordinary native email delivery exists');
 const match=JSON.stringify(message).match(/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/);assert.ok(match);
 const response=await app.call('/auth/confirm',{token:match[1]},cookie?{Cookie:cookie}:{});
 assert.equal(response.status,303,'ordinary native one-use confirmation');
 return response.headers.get('set-cookie')?.split(';')[0];
}
export async function successor(app) {
 const email='successor@spool.test';
 await app.json('/api/owner/erasure/successor',{email,displayName:'Successor Person'},202);
 const cookie=await confirmLatest(app,email);
 assert.equal((await app.call('/api/projects',undefined,{Cookie:cookie})).status,401,'invited member has no owner management');
 return {email,cookie};
}
export async function snapshot(app) {
 const tables=(await app.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all()).results;
 const data={};for(const {name} of tables)data[name]=(await app.DB.prepare(`SELECT * FROM "${name}" ORDER BY ${snapshotOrder(name)}`).all()).results;
 return data;
}
export async function archive(app) {
 const response=await app.request('/api/archive');assert.equal(response.status,200);
 const text=await response.text(),records=text.trim().split('\n').map(line=>JSON.parse(line));
 const data={};for(const record of records)for(const item of record.items??[])if(item.kind==='row')(data[item.table]??=[]).push(item.row);
 return {text,manifest:records[0],data};
}
export const eraseInput=preview=>({confirm:'ERASE MY PERSONAL DATA',planHash:preview.planHash});
export async function restore(app,text) {
 const response=await fetch(app.origin+'/api/restore',{method:'POST',headers:{Origin:app.origin,Cookie:app.cookie,Connection:'close','Content-Type':'application/x-ndjson','X-Confirm-Restore':'yes'},body:text});
 return {status:response.status,body:await response.json()};
}
