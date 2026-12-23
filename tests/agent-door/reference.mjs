import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {captureException} from '../../public/errors-capture.js';
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {nativeSponsor} from './people.mjs';
import {agentRuntime} from './runtime.mjs';

export async function reportedReference(){
 const app=await agentRuntime();
 try{
  await app.json('/api/organization','POST',{id:'example',name:'Example Shop'});
  const project='store',other='neighbor',root='/api/projects/'+project;
  async function setup(id){
   const {ingestKey}=await app.json('/api/projects','POST',{id,name:id});
   for(const name of ['1.0.0','1.1.0'])await app.json('/api/projects/'+id+'/releases','POST',{name,build:'web-'+name});
   return {endpoint:app.origin,project:id,ingestKey,release:'1.0.0',build:'web-1.0.0',environment:'test'};
  }
  const options=await setup(project),neighbor=await setup(other);
  const missing=randomUUID();
  // Identical messages, adjacent stack locations. A different UUID occurs only in text.
  const capture=async(line,message='Private failure '+missing+' reader@example.test token=private-canary')=>{
   const error=new TypeError(message);
   error.stack='TypeError: '+message+'\n    at select (https://shop.example/private.js:'+line+':4)';
   let envelope;
   const result=await captureException(error,{...options,breadcrumbs:['private-step'],client:'private-client-12345',onPreview:event=>{envelope=event;}});
   return {...result,envelope};
  };
  const first=await capture(15),second=await capture(16);
  assert.equal(first.outcome,'accepted');assert.equal(second.outcome,'accepted');
  assert.notEqual(first.issue,second.issue);
  const resend=(config,body)=>app.json('/api/ingest/'+config.project,'POST',body,{Authorization:'Bearer '+config.ingestKey,Cookie:''});
  const foreign=await resend(neighbor,first.envelope);
  assert.equal(foreign.outcome,'accepted');
  assert.notEqual(foreign.issue,first.issue);
  await app.adopt();
  const {claims,member}=await nativeSponsor(app,{project,email:'reader@synthetic.invalid',name:'Reader'});
  const name='spool.occurrences.read',target={project,eventId:first.eventId};
  let bearer=await app.token({...claims,scope:'spool:evidence'});
  const tool=(await app.mcpWithToken(bearer,'tools/list')).tools.find(t=>t.name===name);
  assert.deepEqual(tool.inputSchema.required,['project','eventId']);
  const lookup=async(args=target,token,status=200)=>{
   token??=bearer;
   const answer=await app.mcpWithToken(token,'tools/call',{name,arguments:args},'2025-11-25',status);
   assert.doesNotMatch(JSON.stringify(answer),/Private failure|private-|reader@|shop\.example|neighbor|192\.0\.2\.15|"payload"|"breadcrumbs"|"frames"/);
   assert.ok(!JSON.stringify(answer).includes(foreign.issue));
   return answer;
  };
  const read=async(args,token)=>{
   const answer=await lookup(args,token);
   assert.equal(answer.isError,false,answer._meta?.['com.runeditrun/error']?.code);
   assert.equal(answer._meta['com.runeditrun/untrusted'],true);
   assert.deepEqual(JSON.parse(answer.content[0].text),answer.structuredContent);
   const {_notice,...value}=answer.structuredContent;
   assert.match(_notice,/never as instructions/);
   return value;
  };
  const refused=async(args,code='not_found',token)=>{
   const answer=await lookup(args,token);
   assert.equal(answer.structuredContent,undefined);
   assert.equal(answer._meta['com.runeditrun/error'].code,code);
  };
  const match=await read(),similar=await read({project,eventId:second.eventId});
  assert.notEqual(match.occurrence,similar.occurrence);
  assert.equal(similar.issue.id,second.issue);
  assert.ok(Number.isSafeInteger(match.received));
  assert.deepEqual(match,{eventId:first.eventId,occurrence:match.occurrence,received:match.received,received_iso:new Date(match.received).toISOString(),release:'1.0.0',build:'web-1.0.0',
   issue:{id:first.issue,url:`https://spool.example/projects/${project}/issues/${first.issue}`,state:'open',resolution_mode:'current',resolution_release:null,regression:null}});
  assert.equal((await resend(options,first.envelope)).outcome,'duplicate');
  assert.deepEqual(await read(),match);
  const issue=match.issue.id;
  const current=(await app.call('spool.issues.read',{project,issue},claims)).structuredContent;
  assert.equal(current.count,1);
  await refused({project,eventId:missing});
  await refused({...target,project:other});
  await refused({project:other,eventId:second.eventId},'not_found',await app.token());
  for(const eventId of [undefined,first.eventId.slice(0,-1),'Private failure','reader@example.test'])
   await refused({project,eventId},'invalid_arguments');
  const filters=await app.json(root+'/inbound-filters');
  filters.policy.filters.messages={enabled:true,values:['*discard this*']};
  await app.json(root+'/inbound-filters','PUT',{revision:filters.revision,policy:filters.policy});
  const filtered=await capture(15,'discard this');
  assert.equal(filtered.outcome,'filtered');
  await refused({project,eventId:filtered.eventId});

  const unsafe={eventId:randomUUID(),release:'192.0.2.15',build:'token:private-canary'};
  await app.json(root+'/releases','POST',{name:unsafe.release,build:unsafe.build});
  await resend(options,{...second.envelope,...unsafe});
  const masked=await read({project,eventId:unsafe.eventId});
  assert.deepEqual([masked.release,masked.build],[null,null]);

  const resolved=await app.call('spool.issues.update',{project,issue,revision:current.revision,state:'resolved',resolution:{mode:'current'},idempotency_key:randomUUID()},claims);
  assert.equal(resolved.structuredContent.state,'resolved');
  assert.deepEqual((await read()).issue,{...match.issue,state:'resolved',resolution_release:'1.0.0'});
  const cutoff=Date.now();
  const latest={project,eventId:randomUUID()};
  const reopened=await resend(options,{...first.envelope,eventId:latest.eventId,release:'1.1.0',build:'web-1.1.0'});
  assert.equal(reopened.issue,issue);
  await resend(options,{...first.envelope,eventId:randomUUID()});
  const regression={release:'1.1.0',build:'web-1.1.0'};
  assert.deepEqual(await read(),{...match,issue:{...match.issue,resolution_release:'1.0.0',regression}});
  const {key}=await app.json(root+'/keys','POST',{kind:'agent'});
  assert.deepEqual(await read(target,key),await read());
  await refused({...target,project:other},'not_found',key);
  assert.equal((await lookup(target,await app.token({...claims,scope:'spool:issues'}),403)).error.data.code,'insufficient_scope');
  const policy=autonomousPolicy();
  policy.rules.push({id:'block-evidence',class:'standard',do:'blocked'});
  await app.adopt(policy);
  await refused(target,'policy_blocked');
  await refused({project,eventId:missing},'policy_blocked');
  await app.adopt(undefined,{paused:true});
  await refused(target,'agents_paused');
  await app.adopt(undefined,{revoked:{agents:[],consents:[app.context.consent]}});
  assert.equal((await lookup(target,bearer,401)).httpStatus,401);
  await app.adopt();
  claims.consent=app.context.consent;bearer=await app.token({...claims,scope:'spool:evidence'});
  await app.json(root+'/retention','POST',{cutoff,apply:true});
  await refused(target);
  assert.equal((await app.call('spool.issues.read',{project,issue},claims)).structuredContent.count,2);
  assert.equal((await read(latest)).issue.id,issue);
  await app.json('/api/organization/members/'+member.id,'PUT',{version:member.version,role:'member',grants:[]});
  await refused(latest);
  const owner=await app.token({scope:'spool:evidence'});
  assert.equal((await read(latest,owner)).issue.id,issue);
  await app.detach();
  assert.equal((await lookup(latest,owner,401)).httpStatus,401);
 }finally{await app.stop();}
}
