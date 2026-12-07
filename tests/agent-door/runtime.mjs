import assert from 'node:assert/strict';
import {randomUUID,webcrypto} from 'node:crypto';
import {admissionRuntime,freePort} from '../admission-runtime.mjs';
import {legacyMailRows} from '../legacy-mail.mjs';
import {testOwner} from '../auth.mjs';
import {catalogue} from '../../src/domain/agent-door/catalogue.mjs';
import {signJws,accessToken,policyEnvelope,autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';

// The OS picks the fixture port, so concurrent runs on one host never collide.
export async function agentRuntime(bindings={},network,{deferAgentUpgrade=false,mailProvider='resend',initialBuild,meterDatabase,deferImportMigrations,business='spool-fixture',ownerId=randomUUID(),installationId=randomUUID(),
  origin='https://spool.example',issuer='https://spool-agent-fixture.invalid',ownerEmail=testOwner,publicKeys={},signedSettings,deliverSettings=true}={}){
 const port=await freePort();
 const kid=randomUUID(),sub=ownerId;
 const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const {kty,crv,x,y}=await webcrypto.subtle.exportKey('jwk',pair.publicKey),keys={...publicKeys,[kid]:{kty,crv,x,y,alg:'ES256',use:'sig'}};
 console.log('Native agent fixture: starting emitted Worker');
 const relay=[];
 const recordRelay=async request=>{
  if(mailProvider==='rer'&&request.url===bindings.MAIL_RELAY_URL&&request.method==='POST'){
   relay.push(await request.json());
   return Response.json({messageId:randomUUID()},{status:202});
  }
  if(network)return network(request);
  throw new Error('Unexpected test network destination');
 };
 const app=await admissionRuntime({...bindings,OWNER_EMAIL:ownerEmail,RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId,RER_OWNER_CLAIM_APP_ORIGIN:origin,RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify(keys),RER_BUSINESS_TRUST:JSON.stringify({v:1,issuer,audience:origin,subject:installationId,email:ownerEmail,keys})},{port,hostedMail:true,networkEdge:recordRelay,mailProvider,deferAgentUpgrade,initialBuild,meterDatabase,deferImportMigrations});
 const mail=async()=>(await legacyMailRows(app.origin)).map(row=>JSON.parse(row.message));
 const now=Math.floor(Date.now()/1000);
 const claim=await signJws(pair.privateKey,kid,'rer-owner-claim+jwt',{v:1,iss:issuer,aud:origin,installationId,email:ownerEmail,jti:randomUUID(),iat:now,exp:now+300});
 let cookie='';
 const request=(path,method='GET',body,headers={})=>app.call(path,body,{...cookie?{Cookie:cookie}:{},...headers},method);
 const json=async(...args)=>{const r=await request(...args);const value=await r.json();assert.ok(r.ok,`${args[0]}: HTTP ${r.status} ${JSON.stringify(value).slice(0,200)}`);return value;};
 try{
  console.log('Native agent fixture: Worker and ledger ready');
  const entered=await request('/auth/owner-claim','POST',{token:claim,displayName:'Dana Engineer',returnTo:'/'});
  assert.equal(entered.status,303,'real signed owner claim');cookie=entered.headers.getSetCookie().map(row=>row.split(';')[0]).join('; ');await entered.body?.cancel();assert.ok(cookie);console.log('Native agent fixture: signed owner ready');
  if(deliverSettings){
   const settings=signedSettings?.jws ?? await signJws(pair.privateKey,kid,'rer-business-settings+jwt',{v:1,iss:issuer,aud:origin,sub:installationId,business,email:ownerEmail,owner_id:sub,jti:randomUUID(),iat:now,exp:now+300,rev:1,values:{display_name:'Spool'},logo:null,team:[]});
   await json('/api/rer/business-settings','POST',{settings});console.log('Native agent fixture: durable Business mapping ready');
  }
  const surface={seed:'spool',specialist:'triage engineer',tools:[...catalogue,{scope:'events:read'}]};
  const c={origin,signer:{privateKey:pair.privateKey,kid,issuer,installationId},person:{sub,email:ownerEmail},surface,agentId:'spool-fixture-agent',consent:'spool-fixture-consent',business,seq:0,revision:0};
  let settingsRevision=signedSettings?.revision ?? 1;
  const syncSettings=async(team,detached=false)=>{
   const iat=Math.floor(Date.now()/1000);
   const settings=await signJws(pair.privateKey,kid,'rer-business-settings+jwt',{v:1,iss:issuer,aud:origin,sub:installationId,business,email:ownerEmail,owner_id:sub,jti:randomUUID(),iat,exp:iat+300,rev:++settingsRevision,values:{display_name:'Spool'},logo:null,team,...detached?{detached:true}:{}});
   return json('/api/rer/business-settings','POST',{settings});
  };
  let rpcId=0;
  const mcpWithToken=async(token,method,params={},version='2025-11-25',expectedStatus=200)=>{
   const r=await request('/mcp','POST',{jsonrpc:'2.0',id:++rpcId,method,params:{...params,_meta:{...params._meta,'io.modelcontextprotocol/protocolVersion':version}}},{Authorization:`Bearer ${token}`,Accept:'application/json, text/event-stream','MCP-Protocol-Version':version,'Mcp-Method':method,...params.name?{'Mcp-Name':params.name}:{}});
   const body=await r.json();assert.equal(r.status,expectedStatus,`${method} HTTP ${r.status}: ${JSON.stringify(body).slice(0,250)}`);return body.result??{httpStatus:r.status,error:body.error};
  };
  const mcp=async(method,params={},overrides={},version='2025-11-25',expectedStatus=200)=>mcpWithToken(await accessToken(c,overrides),method,params,version,expectedStatus);
  const token=overrides=>accessToken(c,overrides);
  const call=(name,args={},overrides,proofReference)=>mcp('tools/call',{name,arguments:args,...proofReference?{_meta:{'com.runeditrun/native-proof':proofReference}}:{}},overrides);
  const adopt=async(document=autonomousPolicy(),extra={})=>{
   const {policy,payload}=await policyEnvelope(c,document,extra);const result=await json('/api/rer/agent-policy','POST',{policy});c.seq=payload.seq;c.revision=payload.revision;return result;
  };
  return {...app,get DB(){return app.DB},origin:app.origin,canonicalOrigin:origin,stop:app.close,get cookie(){return cookie},context:c,request,json,mcp,mcpWithToken,token,call,adopt,syncSettings,detach:()=>syncSettings(null,true),mail,relay};
 }catch(error){await app.close();throw error;}
}
