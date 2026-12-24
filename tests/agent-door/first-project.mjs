import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID,webcrypto} from 'node:crypto';
import {agentRuntime} from './runtime.mjs';
import {shopFixture} from '../execution/fixture.mjs';
import {admissionRuntime,freePort} from '../admission-runtime.mjs';
import {providerProject,resumeProject} from './first-project-idp.mjs';
import {authBindings,testOwner,testSetupToken} from '../auth.mjs';
import {hashToken} from '../../src/modules/operator-auth/crypto.mjs';
import {accessToken,autonomousPolicy,policyEnvelope,signJws} from '../../src/modules/agent-door/conformance/crypto.mjs';

function application() {
 const key=randomBytes(32).toString('hex');
 const args={workspace:'Cedar Lane',projectId:'checkout',name:'Cedar Checkout',website:'https://checkout.example',
  release:'1.4.0',build:'web-4',ingestKeySha256:createHash('sha256').update(key).digest('hex')};
 return {key,args};
}
async function customerCapture(app,key,args) {
 const event={version:1,eventId:'checkout-1',release:args.release,build:args.build,environment:'test',type:'TypeError',message:'Checkout sample',frames:[{file:args.website+'/cart.js',line:4,column:1,function:'checkout'}]};
 const ingest=(origin,credential)=>app.request('/api/ingest/'+args.projectId,'POST',event,{Origin:origin,Cookie:'',Authorization:'Bearer '+credential});
 const refused=await ingest('https://other.example',key);assert.equal((await refused.json()).reason,'origin_not_allowed');
 const accepted=await ingest(args.website,key);assert.equal(accepted.status,201);const {issue}=await accepted.json();
 assert.ok((await app.json('/api/projects/'+args.projectId+'/issues')).some(row=>row.id===issue));
 const denied=await app.request('/api/organization','GET',undefined,{Cookie:'',Authorization:'Bearer '+key});assert.equal(denied.status,401);
}
async function sentryCapture(app,address,args) {
 const dsn=new URL(address),id=randomUUID().replaceAll('-','');
 const event={event_id:id,timestamp:Date.now()/1000,platform:'javascript',release:args.release,dist:args.build,exception:{values:[{type:'TypeError',value:'Basket sample',stacktrace:{frames:[{filename:args.website+'/basket.js',function:'basket',lineno:9,colno:2,in_app:true}]}}]}};
 const accepted=await fetch(`${app.origin}/api${dsn.pathname}/envelope/?sentry_key=${dsn.username}&sentry_version=7`,{method:'POST',headers:{Origin:args.website,'Content-Type':'text/plain'},body:'{}\n{"type":"event"}\n'+JSON.stringify(event)});
 assert.equal(accepted.status,200,await accepted.text());
 assert.ok((await app.json('/api/projects/'+args.projectId+'/issues')).some(row=>row.title.includes('Basket sample')));
}
async function ownerLanding(app,args) {
 const publicPage=await app.request('/','GET',undefined,{Cookie:''});assert.match(await publicPage.text(),/>Sign in</);
 const state=await app.json('/setup/state');assert.equal(state.state,'claimed');
 assert.equal((await app.request('/setup')).headers.get('location'),'/');
 const profile=await app.json('/api/organization/me');assert.equal(profile.role,'owner');assert.equal(profile.organization.name,args.workspace);
 assert.equal(profile.profile.name,args.ownerName ?? 'Dana Engineer');assert.equal(profile.projects.length,1);
}

async function claimWithCompanyName(workspace) {
 const app=await admissionRuntime({WORKSPACE_NAME:workspace});
 try {
  const claim=await app.call('/auth/bootstrap',{token:testSetupToken,displayName:'Robin Vale'});
  assert.equal(claim.status,303);
  const Cookie=claim.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
  const projects=await app.call('/api/projects',undefined,{Cookie});
  assert.equal(projects.status,200);
  assert.deepEqual(await projects.json(),[]);
 } finally {await app.close();}
}

async function standaloneSetup(bindings) {
 const policy={...autonomousPolicy(),rules:[{id:'company',class:'*',do:'blocked'}]};
 const app=await admissionRuntime({...bindings,SPOOL_AGENT_POLICY:JSON.stringify(policy)});
 try {
  const claim={token:testSetupToken,displayName:'Robin Vale'};
  const bootstrap=await app.call('/auth/bootstrap',claim);
  assert.equal(bootstrap.status,303);
  const Cookie=bootstrap.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
  const read=async path=>(await app.call(path,undefined,{Cookie})).json();
  assert.deepEqual((await read('/agents/api/policy')).document,policy);
  const updated=autonomousPolicy();
  assert.equal((await app.call('/agents/api/policy',{document:updated},{Cookie},'PUT')).status,200);
  const proof=await hashToken(authBindings(app.origin).SESSION_SECRET,'local-cli','sign-in');
  const retry=()=>app.call('/auth/bootstrap',claim,{'x-rer-local-cli':proof});
  assert.equal((await (await retry()).json()).error,'already_initialized');
  assert.deepEqual((await read('/agents/api/policy')).document,updated);
  const grants='/api/projects/'+bindings.FIRST_PROJECT_ID+'/keys';
  const [key]=await read(grants);
  assert.equal((await app.call(grants+'/'+key.hash,undefined,{Cookie},'DELETE')).status,200);
  const refused=await retry();
  assert.equal(refused.status,409);
  assert.equal((await refused.json()).error,'project_conflict');
  assert.ok((await read(grants)).every(row=>row.revoked!==null));
 } finally {await app.close();}
}

async function unusableSetupAnswer(field, value) {
 const {args}=application();
 const app=await admissionRuntime({
  WORKSPACE_NAME:args.workspace,FIRST_PROJECT_ID:args.projectId,FIRST_PROJECT_NAME:args.name,
  FIRST_PROJECT_INGEST_SHA256:args.ingestKeySha256,[field]:value,
 });
 try {
  const response=await app.call('/auth/bootstrap',{token:testSetupToken,displayName:'Cedar Lane Owner'});
  assert.equal(response.status,400,`${field} must be usable by native capture`);
  assert.equal(await app.DB.prepare('SELECT 1 FROM oa_bootstrap').first(),null);
 } finally {await app.close();}
}

async function unsafeApprovalWebsite() {
 const {args}=application(),app=await agentRuntime();
 try {
  const policy={...autonomousPolicy(),rules:[{id:'company',class:'*',do:'approval',approver:['sponsor'],wait:'P1D'}]};
  await app.adopt(policy);
  const result=await app.call('spool.projects.connect',{
   ...args,website:args.website+'/private?fixture=do-not-store',idempotency_key:randomUUID(),
  });
  assert.equal(result._meta?.['com.runeditrun/error']?.code,'invalid_arguments');
  assert.equal(await app.DB.prepare('SELECT 1 FROM agent_door_approvals').first(),null);
 } finally {await app.close();}
}

export async function previewConnectedIntake() {
 const {args}=application();
 const port=await freePort(),origin='http://127.0.0.1:'+port;
 const issuer='https://business.spool-fixture.invalid',installationId=randomUUID(),kid=randomUUID();
 const {privateKey,publicKey}=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const {kty,crv,x,y}=await webcrypto.subtle.exportKey('jwk',publicKey);
 const keys={[kid]:{kty,crv,x,y,alg:'ES256',use:'sig'}};
 const context={origin,signer:{privateKey,kid,issuer,installationId},person:{sub:randomUUID(),email:testOwner},
  surface:{specialist:'triage engineer',tools:[{scope:'spool:projects'}]},
  agentId:'spool-fixture-agent',consent:'spool-fixture-consent',business:'spool-fixture',seq:0,revision:0};
 // Preview runs the emitted Worker with local bindings and without the dev entry.
 const app=await admissionRuntime({
  AUTH_LOCAL:'true',MAIL_PROVIDER:'none',RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId,
  RER_OWNER_CLAIM_APP_ORIGIN:origin,RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify(keys),
  RER_BUSINESS_TRUST:JSON.stringify({v:1,issuer,audience:origin,subject:installationId,email:testOwner,keys}),
 },{port});
 try {
  const iat=Math.floor(Date.now()/1000);
  const sign=(type,claims)=>signJws(privateKey,kid,type,{v:1,iss:issuer,aud:origin,email:testOwner,jti:randomUUID(),iat,exp:iat+300,...claims});
  const claim=await app.call('/auth/owner-claim',{token:await sign('rer-owner-claim+jwt',{installationId}),displayName:'Cedar Lane Owner',returnTo:'/'});
  assert.equal(claim.status,303,await claim.text());
  const settings=await sign('rer-business-settings+jwt',{sub:installationId,business:context.business,owner_id:context.person.sub,rev:1,values:{display_name:'Spool'},logo:null,team:[]});
  const paired=await app.call('/api/rer/business-settings',{settings});
  assert.equal(paired.status,200,await paired.text());
  const {policy}=await policyEnvelope(context,autonomousPolicy());
  const adopted=await app.call('/api/rer/agent-policy',{policy});
  assert.equal(adopted.status,200,await adopted.text());
  const token=await accessToken(context);
  const call=async(name,params)=>{
   const response=await app.call('/mcp',{
    jsonrpc:'2.0',id:randomUUID(),method:'tools/call',params:{name,arguments:{...params,idempotency_key:randomUUID()}},
   },{Authorization:'Bearer '+token,Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-11-25','Mcp-Method':'tools/call','Mcp-Name':name});
   assert.equal(response.status,200);
   return (await response.json()).result;
  };
  const connected=await call('spool.projects.connect',args);
  assert.equal(connected.isError,false);
  assert.equal(connected.structuredContent.id,args.projectId);
  const proof={project:args.projectId,release:args.release,build:args.build,ingestKeySha256:args.ingestKeySha256};
  const verify=params=>call('spool.projects.verify_intake',params);
  const wrong=await verify({...proof,ingestKeySha256:'0'.repeat(64)});
  assert.equal(wrong.isError,true);
  const {code,status,reason}=wrong._meta['com.runeditrun/error'];
  assert.deepEqual({code,status,reason},{code:'native_refused',status:422,reason:'invalid_ingest_key'});
  const verified=await verify(proof);
  assert.equal(verified.isError,false,JSON.stringify(verified._meta?.['com.runeditrun/error']));
  const {outcome,project,release,build,sampleId,checkedAt}=verified.structuredContent;
  assert.deepEqual({outcome,project,release,build},{outcome:'verified',project:proof.project,release:proof.release,build:proof.build});
  assert.ok(sampleId&&Date.parse(checkedAt)>0);
  console.log('Preview /mcp: projects.connect succeeded, the same digest verified and a wrong digest was refused.');
 } finally {await app.close();}
}

// An app with a Sentry SDK needs the project's DSN; the agent's project list is where it reads it.
async function sentryDsnFromList(app,project,key,done) {
 const dsn=new URL(done(await app.call('spool.projects.list')).items.find(row=>row.id===project).sentry_dsn);
 assert.equal(dsn.username,'INGEST_KEY','Spool does not hold the key');
 const event={event_id:randomUUID().replaceAll('-',''),platform:'ruby',release:'kiosk-sentry-1',exception:{values:[{type:'KeyError',value:'key not found',
  stacktrace:{frames:[{filename:'lib/kiosk.rb',abs_path:'/srv/kiosk/releases/1/lib/kiosk.rb',lineno:4,function:'pay',in_app:true}]}}]}};
 const send=changed=>app.request(`/api${dsn.pathname}/store/?sentry_version=7&sentry_key=${key}`,'POST',{...event,...changed},{Cookie:''});
 assert.equal((await send({})).status,200);
 const later=structuredClone(event.exception);later.values[0].stacktrace.frames[0].abs_path='/srv/kiosk/releases/2/lib/kiosk.rb';
 assert.equal((await send({event_id:randomUUID().replaceAll('-',''),release:'kiosk-sentry-2',exception:later})).status,200);
 const rows=(await app.json(`/api/projects/${project}/issues`)).filter(row=>row.title.startsWith('KeyError'));
 assert.deepEqual(rows.map(row=>row.count),[2],'The next release folder is the same error');
 assert.match(rows[0].short_id,/^CEDAR-KIOSK-/,'A project created by an agent is named in its short IDs');
 return {issue:rows[0].id,again:()=>send({event_id:randomUUID().replaceAll('-',''),release:'kiosk-sentry-2',exception:later}),
  another:(type='PrinterError',what='Kiosk printer is out of paper')=>send({event_id:randomUUID().replaceAll('-',''),release:'kiosk-sentry-2',exception:{values:[{...later.values[0],type,value:`${what} (${type})\n\n  raise ${type}`}]}})};
}

// The owner decides whether a noisy error is silenced. It keeps arriving while the request waits.
async function silenceWhileItRepeats(app,project,{issue,again,another},{call,done,refusal}) {
 const tool='spool.issues.update',read=async()=>done(await app.call('spool.issues.read',{project,issue}));
 await app.adopt({...autonomousPolicy(),rules:[{id:'company',class:'*',do:'autonomous'},{id:'live',class:'live',do:'approval',approver:['sponsor'],wait:'P1D'}]});
 const approve=async answer=>{const {approval}=await app.json('/agents/api/approvals/'+(answer._meta?.['com.runeditrun/approval']??refusal(answer).approval).id);
  return (await app.json(`/agents/api/approvals/${approval.id}/approve`,'POST',{revision:approval.revision,summary_sha256:approval.summary_sha256})).approval;};
 const current=await read(),change={project,issue,state:'suppressed'};
 assert.equal(refusal(await call(tool,change)).code,'invalid_arguments','A change names what it was decided on');
 const byRevision=await call(tool,{...change,revision:current.revision}),byVersion=await call(tool,{...change,version:current.priority_version});
 assert.equal((await again()).status,200);
 assert.equal((await approve(byRevision)).code,'revision_conflict');
 assert.equal((await approve(byVersion)).state,'executed');assert.equal((await read()).state,'suppressed');
 assert.equal(refusal(await call(tool,{...change,state:'acknowledged',version:current.priority_version})).code,'revision_conflict','Another change makes the version stale');
 const misnamed=refusal(await call('spool.alerts.read',{project_id:project}));
 assert.deepEqual([misnamed.code,misnamed.field,misnamed.reason],['invalid_arguments','project','missing']);
 // An untested destination cannot take the change, so nobody is asked to approve it.
 const [rule]=await app.json(`/api/projects/${project}/alerting/rules`),wanted={project,id:rule.id,name:rule.name,enabled:true,channel:rule.channel,destination:rule.destination,kinds:['new_issue','regression','spike'],windowMs:300000,threshold:25,revision:rule.revision};
 const preview=done(await call('spool.alerts.preview',wanted)),untested=refusal(await call('spool.alerts.update',{...wanted,previewToken:preview.token}));
 assert.equal(untested.code,'native_refused');assert.match(untested.reason,/Test this destination/);assert.match(untested.next,/spool\.alerts\.test/);
 // Once the address is tested, one approval starts the rule: its mails do not each wait for another one.
 const tested=done(await call('spool.alerts.test',{project,id:rule.destination}));
 await app.json(`/api/projects/${project}/alerting/destinations/${rule.destination}/review`,'POST',{testId:tested.id});
 const ready=done(await call('spool.alerts.preview',wanted));
 const change25=await call('spool.alerts.update',{...wanted,previewToken:ready.token}),asked=await app.json('/agents/api/approvals/'+refusal(change25).approval.id);
 assert.match(JSON.stringify(asked),/one error happens at least 25 times within 5 minutes/,'The owner sees the number they decide on');
 assert.equal((await approve(change25)).state,'executed');
 const alerted=async()=>(await app.mail()).filter(message=>message.subject.includes(': Kiosk printer is out of paper (PrinterError) (')).length;
 assert.equal((await another()).status,200);
 for(let tries=0;tries<50&&!await alerted();tries++)await new Promise(resolve=>setTimeout(resolve,100));
 assert.equal(await alerted(),1,'The rule the owner approved sends its mail');
 const told=async()=>JSON.parse(done(await app.call('spool.notifications.read',{project})).items.find(row=>row.payload.includes('out of paper')).delivery_states);
 for(let tries=0;tries<50&&!(await told()).accepted;tries++)await new Promise(resolve=>setTimeout(resolve,100));
 assert.deepEqual(await told(),{accepted:1},'The agent reads what became of a notice, not only that there is one');
 await waitingMailAsksAgain(app,{project,call,done,another});
 await app.adopt();
}

// The policy lets the agent widen the rule alone, so nobody said yes to it and each of its mails waits for one. A mail is not lost when the policy changes meanwhile.
async function waitingMailAsksAgain(app,{project,call,done,another}) {
 const external=(id,wait)=>app.adopt({...autonomousPolicy(),rules:[{id:'company',class:'*',do:'autonomous'},{id,class:'external',do:'approval',approver:['sponsor'],wait}]});
 const waiting=async()=>(await app.json('/agents/api/approvals')).approvals.filter(row=>row.state==='pending'&&row.tool==='spool.workers.alert_mail');
 const mails=async()=>(await app.mail()).filter(message=>message.subject.includes(': Kiosk lid is open (LidError) (')).length;
 await app.adopt();
 const [rule]=await app.json(`/api/projects/${project}/alerting/rules`),wanted={project,id:rule.id,name:rule.name,enabled:true,channel:rule.channel,destination:rule.destination,kinds:['new_issue','regression','spike'],windowMs:300000,threshold:20,revision:rule.revision};
 done(await call('spool.alerts.update',{...wanted,previewToken:done(await call('spool.alerts.preview',wanted)).token}));
 await external('outside','P1D');
 assert.equal((await another('LidError','Kiosk lid is open')).status,200);
 // The request for the owner's yes comes with the next minute run.
 let asked=[];for(let tries=0;tries<10&&!asked.length;tries++){await app.schedule(Date.now());asked=await waiting();}
 assert.equal(asked.length,1);assert.equal(await mails(),0);
 // One run finds the message due under the new policy, and the next one is kept for asking again.
 await external('mail','P2D');await app.schedule(Date.now());await app.schedule(Date.now());
 const [next,...more]=await waiting();assert.equal(more.length,0);assert.notEqual(next.id,asked[0].id,'The outdated request gives way to a new one');
 assert.equal((await app.json(`/agents/api/approvals/${next.id}/approve`,'POST',{revision:next.revision,summary_sha256:next.summary_sha256})).approval.state,'executed');
 await app.schedule(Date.now());assert.equal(await mails(),1,'The waiting mail is sent once');
}

// One more browser address, decided by the company's rule for security changes.
async function allowAnotherWebsite(app,{projectId:project,release,build},key,{call,done,refusal}) {
 const tool='spool.projects.allow_origin',website='https://staging.kiosk.example',rule=answer=>({...autonomousPolicy(),rules:[{id:'company',class:'*',do:'autonomous'},{id:'settings',class:'security',...answer}]});
 const send=async()=>(await app.request('/api/ingest/'+project,'POST',{version:1,eventId:randomUUID(),release,build,environment:'test',type:'TypeError',message:'Kiosk sample',frames:[{file:website+'/kiosk.js',line:9,column:1,function:'pay'}]},{Origin:website,Cookie:'',Authorization:'Bearer '+key})).status;
 const listed=async()=>done(await app.call('spool.projects.origins',{project})).items.map(row=>row.origin);
 await app.adopt(rule({do:'blocked'}));
 assert.equal(refusal(await call(tool,{project,website})).code,'policy_blocked');assert.equal(await send(),403);
 await app.adopt(rule({do:'approval',approver:['sponsor'],wait:'P1D'}));
 const pending=await call(tool,{project,website});
 assert.ok(pending._meta?.['com.runeditrun/approval']?.id || refusal(pending)?.approval?.id);
 assert.equal(await send(),403,'A website waits for the company approval');
 await app.adopt({...rule({do:'review'}),reviewers:['sponsor']});
 assert.equal(refusal(await call(tool,{project,website:'not a website'})).code,'invalid_arguments');
 const added=await call(tool,{project,website:website+'/pay?table=4'});assert.equal(done(added).origin,website);
 assert.equal(await send(),201);assert.deepEqual(await listed(),['https://kiosk.example',website]);
 const review=added._meta['com.runeditrun/review'];
 assert.equal((await app.json('/agents/api/reviews/'+review.id+'/undo','POST',{})).review.state,'undone');
 assert.equal(await send(),403,'The reviewer can take the website off again');assert.deepEqual(await listed(),['https://kiosk.example']);
 await app.adopt();
 done(await call(tool,{project,website}));assert.equal(await send(),201);
 assert.equal(done(await call(tool,{project,website})).changed,false);
}

// The agent's whole setup, with no person step: an empty project, its app key,
// its build key, and the first error traced to the original source.
async function agentCreatedProject() {
 const app=await agentRuntime(),{key,args}=application(),fixture=await shopFixture();
 const call=(name,params,overrides)=>app.call(name,{...params,idempotency_key:randomUUID()},overrides);
 const done=result=>{assert.equal(result.isError,false,JSON.stringify(result._meta?.['com.runeditrun/error']));return result.structuredContent;};
 const refusal=result=>result._meta?.['com.runeditrun/error'];
 const digest=value=>createHash('sha256').update(value).digest('hex');
 try {
  await app.adopt();
  const created=done(await call('spool.projects.create',{name:args.name})),project=created.id;
  assert.equal(created.connected,false);
  assert.deepEqual(await app.json(`/api/projects/${project}/keys`),[],'No key is stored that nobody holds');
  const unknown=refusal(await call('spool.projects.connect',args));
  assert.equal(unknown.code,'first_project_already_exists');assert.match(unknown.next,/spool\.projects\.create/);
  const connection={...args,projectId:project};
  const connected=done(await call('spool.projects.connect',connection));
  assert.equal(connected.created,false);
  // The agent can build the Sentry DSN alone: the address Spool answers with, and the key it made.
  await sentryCapture(app,connected.sentry_dsn.replace('INGEST_KEY',key),connection);
  await customerCapture(app,key,connection);
  assert.equal(refusal(await call('spool.projects.connect',{...connection,ingestKeySha256:digest('second')})).code,'project_conflict');
  assert.equal((await app.json(`/api/projects/${project}/alerting/rules`)).length,1);

  // The company adds its next app the same way.
  const kiosk=application(),next=done(await call('spool.projects.create',{name:'Cedar Kiosk'}));
  const second={...kiosk.args,projectId:next.id,name:'Cedar Kiosk',website:'https://kiosk.example'};
  done(await call('spool.projects.connect',second));
  await customerCapture(app,kiosk.key,second);
  assert.deepEqual(done(await app.call('spool.projects.list')).items.map(row=>row.name).sort(),['Cedar Checkout','Cedar Kiosk']);
  await silenceWhileItRepeats(app,next.id,await sentryDsnFromList(app,next.id,kiosk.key,done),{call,done,refusal});
  await allowAnotherWebsite(app,second,kiosk.key,{call,done,refusal});

  const deploy=randomBytes(32).toString('hex'),params={project,kind:'deploy',keySha256:digest(deploy),name:'Build'};
  const held={...autonomousPolicy(),rules:[{id:'company',class:'*',do:'autonomous'},{id:'keys',class:'security',do:'approval',approver:['sponsor'],wait:'P1D'}]};
  await app.adopt(held);
  const pending=await call('spool.credentials.create',params);
  assert.ok(pending._meta?.['com.runeditrun/approval']?.id || refusal(pending)?.approval?.id);
  assert.equal((await app.json(`/api/projects/${project}/keys`)).length,1,'Company approval still decides whether a key is added');
  await app.adopt();
  const narrow=await app.mcp('tools/call',{name:'spool.credentials.create',arguments:{...params,idempotency_key:randomUUID()}},{scope:'spool:credentials'},undefined,403);
  assert.equal(narrow.error.data.code,'insufficient_scope');
  assert.equal(refusal(await call('spool.credentials.create',{...params,kind:'agent'})).code,'invalid_arguments');
  const added=done(await call('spool.credentials.create',params));
  assert.equal(added.created,true);assert.ok(!JSON.stringify(added).includes(deploy));
  assert.equal(done(await call('spool.credentials.create',params)).created,false);
  assert.equal(refusal(await call('spool.credentials.create',{...params,kind:'ingest'})).code,'key_conflict');
  const upload=()=>app.request(`/api/projects/${project}/artifacts`,'POST',{release:args.release,build:args.build,debugId:'cart-map',map:fixture.broken},{Cookie:'',Authorization:'Bearer '+deploy});
  assert.equal((await upload()).status,201);
  const captured=await app.json('/api/ingest/'+project,'POST',{version:1,eventId:randomUUID(),release:args.release,build:args.build,environment:'production',type:fixture.type,message:fixture.message,frames:fixture.frames,breadcrumbs:[]},{Origin:args.website,Cookie:'',Authorization:'Bearer '+key});
  const packet=done(await call('spool.packets.read',{project,issue:captured.issue}));
  assert.equal(packet.events[0].currentLookup[0].original.file,'src/cart.js');
  done(await call('spool.credentials.update',{id:params.keySha256}));
  assert.equal((await upload()).status,401);
  assert.equal(refusal(await call('spool.credentials.create',params)).code,'key_conflict','A revoked key stays revoked');
 } finally {await app.close();}
}

async function captureAgain(app,key,args) {
 const event={version:1,eventId:randomUUID(),release:args.release,build:args.build,environment:'test',type:'TypeError',message:'Checkout sample',frames:[{file:args.website+'/cart.js',line:4,column:1,function:'checkout'}]};
 const accepted=await app.request('/api/ingest/'+args.projectId,'POST',event,{Origin:args.website,Cookie:'',Authorization:'Bearer '+key});
 assert.equal(accepted.status,201);await app.schedule(Date.now());return (await accepted.json()).issue;
}
async function resolveIssue(app,project,id) {
 const {revision}=(await app.json(`/api/projects/${project}/issues`)).find(row=>row.id===id);
 await app.json(`/api/projects/${project}/issues/${id}`,'PATCH',{state:'resolved',resolution:'plain',revision});
}
/** With nothing set up beyond the project itself, the owner hears once that a fixed error is back. */
async function returnIsHeard(app,key,args) {
 const sent=app.relay.length,issue=await captureAgain(app,key,args);
 assert.equal(app.relay.length,sent,'An open error is not announced again');
 await resolveIssue(app,args.projectId,issue);
 await captureAgain(app,key,args);await captureAgain(app,key,args);
 assert.equal(app.relay.length,sent+1,'The return is announced once');
 assert.equal((await app.json(`/api/projects/${args.projectId}/alerts`))[0].kind,'regression');
}

/** An older rule keeps its scope until someone adds returns. An agent does it in one step, as far as
 * company policy lets it change rules, and an alert that quiet hours hold is still sent afterwards. */
async function agentAddsReturns(app,key,args) {
 const project=args.projectId,relayed=()=>app.relay.length,hour=new Date().getUTCHours();
 const quiet=(quiet_start,quiet_end)=>app.json(`/api/projects/${project}/alerting/digest-settings`,'PUT',{timezone:'UTC',destination:null,daily:false,weekly:false,personal_daily:false,personal_weekly:false,hour:9,quiet_start,quiet_end});
 const listed=async()=>{const answer=await app.call('spool.alerts.read',{project});assert.equal(answer.isError,false);return answer.structuredContent.items[0];};
 const add=async rule=>app.call('spool.alerts.update',{project,id:rule.id,name:rule.name,enabled:true,channel:rule.channel,destination:rule.destination,kinds:['new_issue','regression'],windowMs:rule.window_ms,threshold:rule.threshold,revision:rule.revision,idempotency_key:randomUUID()});
 await quiet(null,null);
 const before=relayed(),issue=await captureAgain(app,key,args);
 await resolveIssue(app,project,issue);await captureAgain(app,key,args);
 assert.equal(relayed(),before,'The older rule still tells of new errors only');
 const rule=await listed();assert.equal(rule.misses_returns,true);
 await quiet(hour,(hour+3)%24);
 const fresh={version:1,eventId:randomUUID(),release:args.release,build:args.build,environment:'test',type:'RangeError',message:'Receipt sample',frames:[{file:args.website+'/receipt.js',line:8,column:1,function:'receipt'}]};
 assert.equal((await app.request('/api/ingest/'+project,'POST',fresh,{Origin:args.website,Cookie:'',Authorization:'Bearer '+key})).status,201);
 await app.schedule(Date.now());assert.equal(relayed(),before,'Quiet hours hold the new error');
 await app.adopt({...autonomousPolicy(),rules:[{id:'company',class:'*',do:'blocked'}]});
 assert.equal((await add(rule))._meta?.['com.runeditrun/error']?.code,'policy_blocked');
 await app.adopt();
 const added=await add(rule);assert.equal(added.isError,false,JSON.stringify(added._meta?.['com.runeditrun/error']));
 const changed=await listed();assert.deepEqual([changed.misses_returns,changed.kinds,changed.revision],[false,'["new_issue","regression"]',rule.revision+1]);
 await quiet(null,null);await app.schedule((Math.floor(Date.now()/900000)+1)*900000);await app.schedule(Date.now());
 assert.equal(relayed(),before+1,'The held new error is sent under the changed rule');
 await resolveIssue(app,project,issue);await captureAgain(app,key,args);await captureAgain(app,key,args);
 assert.equal(relayed(),before+2,'The return is now told once');
}

/** A dry run reaches nobody. The live rule that mails the owner decides the
 * replay, and only the saved comparison and the door's own records change. */
async function dryRunReachesNobody(app) {
 await app.json('/api/projects/checkout/alerting/digest-settings','PUT',{timezone:'Australia/Brisbane',destination:null,daily:false,weekly:false,personal_daily:false,personal_weekly:false,hour:9,quiet_start:22,quiet_end:7});
 const names=(await app.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*'").all()).results.map(row=>row.name)
  .filter(name=>!name.startsWith('agent_door_')&&!['dry_runs','audit_actor_links'].includes(name));
 const live=async()=>{const rows=await app.DB.batch(names.map(name=>app.DB.prepare(`SELECT * FROM "${name}"`)));return Object.fromEntries(names.map((name,index)=>[name,rows[index].results]));};
 const before=await live(),sent=app.relay.length;
 const event=(at,line,name='nextTide')=>({at,type:'RangeError',message:'Invalid tide date',frames:[{file:'src/tide.js',line,function:name}]});
 const answer=await app.call('spool.projects.dry_run',{project:'checkout',from:'2026-03-01T00:00:00Z',to:'2026-03-31T00:00:00Z',source:'Old tracker',idempotency_key:randomUUID(),cases:[
  {id:'OLD-1',title:'RangeError: Invalid tide date',alerts:1,events:[event('2026-03-31T09:30:00+10:00',7)]},
  {id:'OLD-2',title:'RangeError: Invalid tide date again',alerts:0,events:[event('2026-03-31T09:40:00+10:00',7),event('2026-03-31T10:30:00+10:00',7)]},
  {id:'OLD-3',title:'Home page is down',kind:'check',at:'2026-03-04T00:00:00Z',count:9,alerts:9},
  {id:'OLD-4',title:'RangeError: Payment failed at night',alertTimes:['2026-03-05T02:10:00+10:00'],events:[event('2026-03-05T02:10:00+10:00',90,'payAtNight')]},
 ]},{scope:'spool:projects'});
 assert.equal(answer.isError,false,JSON.stringify(answer._meta?.['com.runeditrun/error']));
 const {basis,cases,examples,url}=answer.structuredContent;
 assert.deepEqual([basis,cases,examples.map(row=>[row.title,row.better])],['replay',4,
  [['Home page is down','old'],['RangeError: Payment failed at night','old'],['RangeError: Invalid tide date','same'],['RangeError: Invalid tide date again','same']]]);
 assert.match(examples[1].new,/Told someone once at 2026-03-04 21:00 UTC\.$/,'An alert quiet hours held reaches someone when they end');
 assert.match(examples[2].new,/^One issue, shared with 1 other problem here\. Told someone once at 2026-03-30 23:30 UTC\.$/,'The live rule decided');
 // What the team decided is replayed too, and a website the project does not list is refused as it is live.
 const page={platform:'javascript',page:'https://partner.example/tides'},known={...event('2026-03-02T09:00:00Z',9),type:'TideError'};
 const second=await app.call('spool.projects.dry_run',{project:'checkout',from:'2026-03-01T00:00:00Z',to:'2026-03-31T00:00:00Z',source:'Old tracker',idempotency_key:randomUUID(),cases:[
  {id:'OLD-4',title:'Came back after a fix',alertTimes:['2026-03-02T09:00:00Z','2026-03-09T09:00:00Z'],decisions:[{at:'2026-03-03T09:00:00Z',action:'resolve'}],events:[known,{...known,at:'2026-03-09T09:00:00Z'}]},
  {id:'OLD-5',title:'On a partner site',alerts:1,events:[{...event('2026-03-05T09:00:00Z',11),...page}]},
  {id:'OLD-6',title:'A flood of which one event was kept',count:5000,alerts:1,events:[{...event('2026-03-06T09:00:00Z',13),id:'one'},{...event('2026-03-06T09:00:00Z',13),id:'one'}]},
 ]},{scope:'spool:projects'});
 assert.equal(second.isError,false,JSON.stringify(second._meta?.['com.runeditrun/error']));
 const rows=Object.fromEntries(second.structuredContent.examples.map(row=>[row.case,row]));
 assert.deepEqual([rows['OLD-4'].better,rows['OLD-4'].alerts.map(alert=>alert.at)],['old',['2026-03-02T09:00:00.000Z']],'The only rule here is about new errors');
 assert.match(rows['OLD-4'].note,/Spool marked it “came back after it was resolved” at 2026-03-09 09:00 UTC, but no alert rule here passes that on\./);
 assert.deepEqual([rows['OLD-5'].better,rows['OLD-5'].new],['old','Not kept: it came from https://partner.example, and this project does not accept errors from that website.']);
 assert.match(rows['OLD-6'].note,/1 event came with an id that was here already\..*Judged on 1 event of 5,000\./);
 assert.deepEqual(await live(),before,'No live row changed');
 await app.schedule(Date.now());
 assert.equal(app.relay.length,sent,'Nobody was told');
 assert.equal((await app.json('/api'+new URL(url).pathname)).all.length,4,'Every case stays readable');
 await splitProblemsJoined(app);
}

/** An agent takes a dry run that splits to a saved rule set, sees the second one join, and puts the old set back. */
async function splitProblemsJoined(app) {
 const scope={scope:'spool:projects spool:evidence spool:grouping'},project='checkout',at=day=>`2026-03-${day}T09:00:00Z`;
 const thrown=(day,type,message,name)=>({at:at(day),type,message,frames:[{file:'src/berth.js',line:7,function:name}]});
 const cases=[
  {id:'OLD-7',title:'Berth taken',events:[thrown(10,'BerthTaken','Berth 7001 was taken by another boat','book'),thrown(11,'BerthTaken','Berth 7002 was taken by another boat','move')]},
  {id:'OLD-8',title:'Joined by hand',events:[thrown(12,'TypeError','Cannot read properties of undefined','draw'),thrown(13,'TypeError','Cannot read properties of undefined','load')]},
  {id:'OLD-9',title:'Queue full at sea',events:[thrown(14,'QueueFull','The boat queue is full','send'),thrown(15,'QueueFull','The boat queue is full','retry')]},
  {id:'OLD-10',title:'Queue full on land',events:[thrown(16,'QueueFull','The boat queue is full','store')]},
 ];
 const call=async(tool,args)=>{const answer=await app.call(tool,{project,...args},scope);return {value:answer.structuredContent,error:answer._meta?.['com.runeditrun/error'],failed:answer.isError};};
 const run=async()=>(await call('spool.projects.dry_run',{from:at('01'),to:at(31),source:'Old tracker',cases,idempotency_key:randomUUID()})).value.grouping_rules;
 const {policy,revision,not_joined,...counts}=await run();
 assert.deepEqual(counts,{split:3,joined:1,issues_now:7,issues_after:6});
 assert.equal(policy.fingerprint,'error.type:BerthTaken error.value:"Berth * was taken by another boat" -> berth-was-taken-by');
 assert.deepEqual(not_joined.map(row=>[row.case,row.like]),[['OLD-8',undefined],['OLD-9','OLD-10']],'No rule takes in another fault');
 const {value:{token}}=await call('spool.grouping.preview_rules',{policy});
 const save=()=>call('spool.grouping.save_rules',{policy,revision,previewToken:token,idempotency_key:randomUUID()});
 assert.equal((await save()).value.revision,revision+1);
 const after=await run();assert.deepEqual([after.split,after.joined,after.issues_now],[2,0,6],'The second dry run uses the saved rules');
 const stale=await save();assert.equal(stale.failed,true);assert.match(JSON.stringify(stale.error),new RegExp(`"current_revision":${revision+1}\\b`));
 assert.equal((await call('spool.grouping.undo_rules',{revision:revision+1,idempotency_key:randomUUID()})).value.policy.fingerprint,'');
}

export async function firstProject() {
 await agentCreatedProject();
 await previewConnectedIntake();
 const {key,args}=application();
 const bindings={WORKSPACE_NAME:args.workspace,FIRST_PROJECT_ID:args.projectId,FIRST_PROJECT_NAME:args.name,
  FIRST_PROJECT_INGEST_SHA256:args.ingestKeySha256,FIRST_PROJECT_WEBSITE:args.website,FIRST_PROJECT_RELEASE:args.release,FIRST_PROJECT_BUILD:args.build};
 await claimWithCompanyName(args.workspace);
 await standaloneSetup(bindings);
 await providerProject(bindings);
 await providerProject({...bindings,FIRST_PROJECT_RELEASE:'invalid/release'},{invalidAnswers:true});
 await resumeProject(bindings);
 await unusableSetupAnswer('FIRST_PROJECT_RELEASE','Sentry release name');
 await unusableSetupAnswer('FIRST_PROJECT_BUILD','[sentry:no-dist]');
 await unusableSetupAnswer('FIRST_PROJECT_ID','..');
 await unsafeApprovalWebsite();
 const invalid=await admissionRuntime({...bindings,FIRST_PROJECT_RELEASE:'invalid/release'});
 try {
  const refused=await invalid.call('/auth/bootstrap',{token:testSetupToken,displayName:'Cedar Lane Owner'});
  assert.equal(refused.status,400);assert.equal(refused.headers.get('set-cookie'),null);
  assert.equal(await invalid.DB.prepare('SELECT 1 FROM oa_bootstrap').first(),null,'invalid answers cannot spend the claim');
 } finally {await invalid.close();}

 const relayUrl='https://relay.example.test/send';
 const claimed=await agentRuntime({...bindings,MAIL_RELAY_URL:relayUrl,MAIL_RECIPIENTS:'owner'},undefined,{mailProvider:'rer'});
 try {
  await ownerLanding(claimed,args);
  const [route] = await claimed.json('/api/projects/checkout/alerting/rules');
  assert.equal(route.enabled,1);
  assert.deepEqual(JSON.parse(route.kinds),['new_issue','regression']);
  const tool='spool.projects.verify_intake';
  await claimed.adopt();
  const params={project:args.projectId,release:args.release,build:args.build,ingestKeySha256:args.ingestKeySha256};
  const check=(overrides={})=>claimed.call(tool,{...params,...overrides,idempotency_key:randomUUID()},{scope:'spool:projects'});
  const limited=await claimed.mcp('tools/call',{name:tool,arguments:{...params,idempotency_key:randomUUID()}},{scope:'spool:evidence'},undefined,403);
  assert.equal(limited.error.data.code,'insufficient_scope');
  const result=await check();
  assert.ok(!result.isError,JSON.stringify(result));
  const {outcome,project,release,build,sampleId,checkedAt}=result.structuredContent;
  assert.deepEqual({outcome,project,release,build},{outcome:'verified',project:args.projectId,release:args.release,build:args.build});
  assert.ok(sampleId&&Date.parse(checkedAt)>0);
  const invalidKey=await check({ingestKeySha256:'0'.repeat(64)});
  const invalidBuild=await check({build:'missing'});
  assert.equal(invalidKey._meta['com.runeditrun/error'].reason,'invalid_ingest_key');
  assert.equal(invalidBuild._meta['com.runeditrun/error'].reason,'unregistered_release_or_build');
  const unauthenticated=await claimed.request('/api/projects/checkout/intake-proof','POST',{
   release,build,ingestKeySha256:args.ingestKeySha256,
  },{Cookie:'',Authorization:'Bearer '+key});
  assert.equal(unauthenticated.status,401);
  const tables=['events','issues','alerts','alert_intents','alert_history','alert_mail_jobs','alert_mail_attempts','integration_deliveries'];
  const counts=async()=>Object.fromEntries(await Promise.all(tables.map(async table=>[
   table,(await claimed.DB.prepare(`SELECT COUNT(*) n FROM ${table}`).first()).n,
  ])));
  const beforeCron=await counts();
  assert.ok(Object.values(beforeCron).every(count=>count===0));
  assert.equal(claimed.relay.length,0);
  await claimed.schedule(Date.now()+300000);
  const afterCron=await counts();
  assert.deepEqual(afterCron,beforeCron);
  assert.equal(claimed.relay.length,0);
  console.log(JSON.stringify({receipt:{project,release,build,sampleId,checkedAt},beforeCron,afterCron,relayPosts:claimed.relay.length}));
  await customerCapture(claimed,key,args);
  await claimed.schedule(Date.now());
  const jobs = (await claimed.DB.prepare('SELECT message FROM alert_mail_jobs WHERE project=?').bind(args.projectId).all()).results;
  assert.deepEqual(jobs.map(job=>JSON.parse(job.message).to),[[testOwner]]);
  assert.equal(claimed.relay.length,1);
  const [alert]=await claimed.json('/api/projects/checkout/alerts');
  assert.equal(alert.kind,'new_issue');
  console.log(JSON.stringify({ordinaryCapture:alert.kind,relayPosts:claimed.relay.length,mailJobs:jobs.length}));
  await returnIsHeard(claimed,key,args);
  // A project set up by an earlier version keeps the rule it was given.
  await claimed.DB.prepare(`UPDATE alert_rules SET kinds='["new_issue"]' WHERE id=?`).bind(route.id).run();
  await dryRunReachesNobody(claimed);
  await agentAddsReturns(claimed,key,args);
  const replay=await claimed.request('/auth/bootstrap','POST',{token:testSetupToken,displayName:'Different owner'});assert.equal(replay.status,409);
  assert.equal((await claimed.json('/api/projects/checkout/keys')).length,1);
  assert.deepEqual((await claimed.json('/api/projects/checkout/alerting/rules')).map(rule=>rule.id),[route.id]);
 } finally {await claimed.close();}

 const app=await agentRuntime({WORKSPACE_NAME:args.workspace});
 try {
  const sessionCount=async()=>(await app.DB.prepare('SELECT COUNT(*) n FROM oa_sessions').first()).n;
  const sessions=await sessionCount(),tool='spool.projects.connect',options={...args,ownerName:'Cedar Lane Owner',idempotency_key:randomUUID()};
  assert.deepEqual(await app.json('/api/projects'),[]);
  const direct=await app.request('/api/organization/projects','POST',args,{Cookie:''});assert.equal(direct.status,401);
  const securityReview={...autonomousPolicy(),rules:[{id:'company',class:'*',do:'autonomous'},{id:'intake',class:'security',do:'approval',approver:['sponsor'],wait:'P1D'}]};
  await app.adopt(securityReview);
  const held=await app.call(tool,{...options,idempotency_key:randomUUID()});
  assert.ok(held._meta?.['com.runeditrun/approval']?.id || held._meta?.['com.runeditrun/error']?.approval?.id);
  assert.deepEqual(await app.json('/api/projects'),[]);
  assert.equal((await app.json('/api/organization/me')).organization,null);
  await app.adopt();
  const refused=await app.mcp('tools/call',{name:tool,arguments:options},{scope:'spool:evidence'},undefined,403);
  assert.equal(refused.error.data.code,'insufficient_scope');assert.deepEqual(await app.json('/api/projects'),[]);
  const call=()=>app.call(tool,options);
  const result=await call();assert.ok(!result.isError,result._meta?.['com.runeditrun/error']?.code);assert.equal(result.structuredContent.id,args.projectId);
  assert.deepEqual((await call()).structuredContent,result.structuredContent);
  assert.equal(await sessionCount(),sessions,'the agent never creates a person session');
  await ownerLanding(app,options);
  await customerCapture(app,key,args);
  const collision=await app.call(tool,{...options,workspace:'Other company',idempotency_key:randomUUID()});
  assert.equal(collision.isError,true);assert.equal((await app.json('/api/organization/me')).organization.name,args.workspace);
  const second=await app.call(tool,{...options,projectId:'other-project',idempotency_key:randomUUID()});
  assert.equal(second.isError,true);assert.equal((await app.json('/api/projects')).length,1);
  const keys=await app.json('/api/projects/checkout/keys');assert.equal(keys.length,1);
  await app.json('/api/projects/checkout/keys/'+keys[0].hash,'DELETE');
  const retry=await app.call(tool,{...options,idempotency_key:randomUUID()});assert.equal(retry.isError,true);
  assert.equal((await app.json('/api/projects/checkout/keys')).filter(row=>row.revoked===null).length,0);
 } finally {await app.close();}
 console.log('First project ready through signed owner and provider grants, local installer recovery, and the Business agent door. Real scoped capture, owner sign-in, replay, conflicting company and revocation checked.');
}
