import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {nativeSponsor} from '../agent-door/people.mjs';
import {isolated,captured,done,error} from './delegation-fixture.mjs';

// The invitation is delivered to the runtime's isolated development outbox.
await isolated(async(app,github)=>{
 const shop=await captured(app,'sponsor-shop');
 const {project,root,input,read,advance}=shop;
 const {member,claims}=await nativeSponsor(app,{project,email:'delegate@synthetic.invalid',name:'Synthetic sponsor'});
 const membership='/api/organization/members/'+member.id;
 await app.json(membership,'PUT',{version:member.version,role:'admin',grants:[]});
 const proposal=done(await app.call('spool.fixes.create',{project,...input,idempotency_key:randomUUID()},claims));
 const {delegationOffer}=await shop.get(proposal.id);
 assert.ok(delegationOffer);
 const grant=await app.json(root+'/'+proposal.id+'/delegate','POST',{revision:proposal.revision,confirmation:delegationOffer.confirmation,untilWithdrawn:true});
 const proof=(await read(proposal.id,claims)).proofReference;
 assert.ok(proof);
 assert.equal((await read(proposal.id)).proofReference,null);
 assert.equal(error(await advance(proposal.id,proof)).code,'native_proof_required');
 const denied=await app.mcp('tools/call',{name:'spool.fixes.advance',arguments:{project,id:proposal.id,idempotency_key:randomUUID()},
  _meta:{'com.runeditrun/native-proof':proof}},{...claims,scope:'spool:evidence'},'2025-11-25',403);
 assert.equal(denied.error.data.code,'insufficient_scope');
 let crossed,release;
 const waiting=new Promise(resolve=>{crossed=resolve;});
 const hold=new Promise(resolve=>{release=resolve;});
 github.intercept=async(request,response)=>{
  if(request.url.endsWith('/access_tokens')){crossed();await hold;}
  return response;
 };
 const pending=advance(proposal.id,proof,claims);
 await Promise.race([waiting,pending.then(()=>{throw Error('No scoped token request');})]);
 try {
  await app.json(membership,'PUT',{version:member.version+1,role:'read-only',grants:[{project,role:'read-only'}]});
 } finally {release();}
 assert.ok(error(await pending));
 assert.equal(error(await advance(proposal.id,proof,claims)).code,'not_found');
 assert.deepEqual(github.requests.map(r=>r.method),['POST','DELETE']);
 assert.equal(github.live(),0);
 assert.equal((await shop.get(proposal.id)).permission,null);
 await app.json(root+'/delegations/'+grant.id+'/withdraw','POST',{});
 console.log('Native sponsor narrowing after token mint revoked the token before any repository operation.');
},{mailProvider:'resend'});
