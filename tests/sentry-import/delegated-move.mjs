import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { agentRuntime } from '../agent-door/runtime.mjs';
import { sentryDoorClient, sentryImportCli } from '../../scripts/sentry-import.mjs';
import { bugsnagImportCli } from '../../scripts/bugsnag-import.mjs';
import { bugsnagFixture } from '../fixtures/bugsnag/organization.mjs';
import { exportCapture } from '../../scripts/sentry-export.mjs';
import { autonomousPolicy, signJws } from '../../src/modules/agent-door/conformance/crypto.mjs';
import { checkScreens } from './move-in-screens.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const basic = { namespace:'sentry-csv:cedar-events', name:'errors.csv', bytes:Buffer.from(
 'id,issue,project,timestamp,title,environment,level\r\n'+
 '1aaabbbbccccddddeeeeffff00001111,CHECKOUT-2,checkout,2026-11-29T22:00:00Z,"Checkout, ""failed""",production,error\r\n'+
 '2aaabbbbccccddddeeeeffff00001111,CHECKOUT-2,checkout,2026-11-29T23:00:00Z,Checkout retry,production,warning\r\n',
) };

async function snapshot(app,before=false) {
 const result={};
 for(const table of ['projects','issues','events','releases','spool_members','spool_member_invites','spool_project_teams',
  'spool_project_grants','spool_pending_roster_members','spool_pending_roster_scopes',...before?[]:['spool_roster_sign_in_links'],
  'oa_operators','oa_sessions','spool_import_proposals','short_id_prefixes']) {
  result[table]=(await app.DB.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results;
 }
 return result;
}
async function post(app, action, fixture, body, {legacy=false, scope='spool:import', claims={}}={}) {
 const token=legacy ? await legacyGrant(app,action,fixture.namespace,body) : await app.token({scope,...claims});
 const response=await app.request('/api/rer/import/'+action,'POST',body,
  {Cookie:'',Authorization:'Bearer '+token,'X-Import-Source':fixture.namespace});
 const json=await response.json();
 return {status:response.status,json};
}
async function legacyGrant(app,action,namespace,body) {
 const { privateKey,kid,issuer,installationId }=app.context.signer, now=Math.floor(Date.now()/1000);
 return signJws(privateKey,kid,'rer-import-grant+jwt',{v:1,iss:issuer,aud:app.canonicalOrigin,installationId,
  email:app.context.person.email,jti:randomUUID(),iat:now,exp:now+300,action,namespace,maxBytes:2097152,maxChunks:32,maxRecords:1000,
  ...action==='apply'?{fingerprint:body.reviewedFingerprint,approvalRecordId:'delegated-baseline',
   approvedAt:'2026-11-29T23:00:00.000Z'}:{}});
}
async function json(app,action,fixture,body,options) {
 const result=await post(app,action,fixture,body,options);
 assert.equal(result.status,200,`${action} ${result.status} ${JSON.stringify(result.json).slice(0,400)}`);
 return result.json;
}
async function upload(app,fixture,options) {
 const { name,bytes }=fixture, totalChunks=Math.ceil(bytes.length/65536);
 let uploadId;
 for(let index=0;index<totalChunks;index++) {
  const chunk=bytes.subarray(index*65536,(index+1)*65536);
  const result=await json(app,'uploads',fixture,{uploadId,name,totalBytes:bytes.length,totalChunks,bundleSha256:digest(bytes),
   index,chunkSha256:digest(chunk),base64:chunk.toString('base64')},options);
  uploadId=result.uploadId;
 }
 return uploadId;
}
async function finish(app,action,fixture,body,state,options) {
 for(let i=0;i<40;i++){
  const next=await json(app,action,fixture,body,options);
  if(next.job?.state===state)return next.job;
  assert.ok(['queued','applying','undoing'].includes(next.job?.state),JSON.stringify(next));
 }
 assert.fail(`${action} did not complete`);
}

export async function delegatedMove({before=false, browser=false}={}) {
 const capture=JSON.parse(await readFile(new URL('../fixtures/sentry/lantern-api-capture.json',import.meta.url),'utf8'));
 const {bundle}=exportCapture(withSecondKey(capture));
 const fixture={namespace:'sentry-org:'+bundle.organization.slug,name:'sentry-organization.json',bytes:Buffer.from(JSON.stringify(bundle))};
 const app=await agentRuntime({
  WORKSPACE_NAME:'Lantern Atlas',FIRST_PROJECT_ID:'local-portal',FIRST_PROJECT_NAME:'Lantern Portal',
  FIRST_PROJECT_INGEST_SHA256:digest(randomUUID()),...before?{RER_IMPORT_DOOR:'on'}:{},
  MAIL_RELAY_URL:'https://relay.example.test/api/managed-mail/send',MAIL_RECIPIENTS:'any',
 }, undefined, {mailProvider:'rer'});
 try {
  if (!before) assert.equal((await app.json('/api/imports/business')).enabled,true,'the link to the Business opens imports');
  await app.adopt(undefined,{exp:Math.floor(Date.now()/1000)+870});
  assert.equal((await app.json('/api/imports/business')).enabled,true);
  const original=await snapshot(app,before);
  if(before){
   const delegated=await post(app,'uploads',fixture,{uploadId:randomUUID()});
   assert.ok([401,403,404].includes(delegated.status));
   const csv=await post(app,'uploads',basic,{name:basic.name,totalBytes:basic.bytes.length,totalChunks:1,
    bundleSha256:digest(basic.bytes),index:0,chunkSha256:digest(basic.bytes),base64:basic.bytes.toString('base64')},{legacy:true});
   assert.ok([400,403,404,409,422].includes(csv.status));
   const orgFile=await upload(app,fixture,{legacy:true});
   const preview=await json(app,'plan',fixture,{uploadId:orgFile},{legacy:true});
   await finish(app,'apply',fixture,{planId:preview.planId,reviewedFingerprint:preview.fingerprint},'completed',{legacy:true});
   const state=await snapshot(app,true);
   assert.equal(state.spool_members.length, original.spool_members.length);
   assert.equal(state.spool_import_proposals.filter(row=>row.kind==='member').length,48);
   assert.equal(app.relay.length,0);
   console.log(JSON.stringify({phase:'before',delegateStage:delegated.status,directCsvStage:csv.status,nativeMembersAdded:0,sourceMembers:48,mail:app.relay.length}));
   return;
  }

  // Simulate an existing paired installation that has never saved a setting.
  await directBugsnag(app,original);
  await app.DB.prepare('DELETE FROM ik_door_settings').run();
  const csvTime=await directCsv(app,original);
  assert.equal((await app.json('/api/imports/business')).enabled,true);
  const started=performance.now();
  assert.equal((await post(app,'uploads',fixture,{uploadId:randomUUID()},{scope:'spool:evidence'})).status,403);
  assert.equal((await post(app,'uploads',fixture,{uploadId:randomUUID()},{claims:{business:'another-company'}})).status,401);
  const uploadId=await upload(app,fixture);
  const preview=await json(app,'plan',fixture,{uploadId});
  assert.equal(preview.counts.rejected,0);
  assert.deepEqual(preview.roster,{active:44,held:4,existing:0});
  console.log('Delegated Sentry preview retained the expected source people');
  assert.deepEqual(await snapshot(app),original);
  const previewed=performance.now();
  const body={planId:preview.planId,reviewedFingerprint:preview.fingerprint};
  const wrong=(preview.fingerprint[0]==='0'?'1':'0')+preview.fingerprint.slice(1);
  assert.equal((await post(app,'apply',fixture,{...body,reviewedFingerprint:wrong})).status,403);
  await app.adopt({...autonomousPolicy(),rules:[{id:'all',class:'*',do:'autonomous'},...['sensitive','access'].map(id=>({id,class:id,do:'review'}))],reviewers:['sponsor']});
  const completed=await finish(app,'apply',fixture,body,'completed');
  const {reviews}=await app.json('/agents/api/reviews');
  assert.equal(reviews.length,1,'an import that ran in many steps asks for one review');
  assert.match(reviews[0].summary.items[0],/^Import from [a-z0-9-]+, \d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
  await app.adopt();
  const applied=performance.now();
  console.log('Delegated Sentry apply completed');
  const reportClient=sentryDoorClient({organization:bundle.organization.slug,
   transport:async(action,input,namespace,headers)=>app.request('/api/rer/import/'+action,'POST',input,
    {...headers,Cookie:'',Authorization:'Bearer '+await app.token({scope:'spool:import'}),'X-Import-Source':namespace})});
  const reconciled=await reportClient.reconcile(body.planId);
  assert.equal(reconciled.ok,true);
  const state=await snapshot(app);
  assert.equal(state.spool_members.length-original.spool_members.length,44);
  assert.deepEqual(state.spool_member_invites,original.spool_member_invites);
  assert.deepEqual(state.oa_operators,original.oa_operators);
  assert.deepEqual(state.oa_sessions,original.oa_sessions);
  assert.deepEqual(state.spool_project_grants,original.spool_project_grants);
  const people=state.spool_import_proposals.filter(row=>row.kind==='member').map(row=>JSON.parse(row.payload));
  assert.deepEqual(people.filter(row=>row.directory.state==='held').map(row=>row.sourceState).sort(),['inactive','pending','suspended','unavailable']);
  const sample=people.find(row=>row.grants.length>1);
  const native=state.spool_members.find(row=>row.email===sample.email);
  assert.ok(native);
  assert.deepEqual(state.spool_pending_roster_scopes.filter(row=>row.member===native.id).map(row=>[row.project,row.role]).sort(),
   sample.grants.map(row=>[row.project,row.role]).sort());
  const agentFacts=(await app.DB.prepare("SELECT row FROM agent_door_audit WHERE json_extract(row,'$.tool')='spool.import.apply'").all()).results.map(row=>JSON.parse(row.row));
  assert.ok(agentFacts.some(row=>row.outcome==='done'&&row.agent.id===app.context.agentId));
  const replay=await json(app,'apply',fixture,body,{claims:{consent:randomUUID()}});
  assert.equal(replay.job.id,completed.id);
  assert.deepEqual(await snapshot(app),state);
  const occupiedCsv={...basic,namespace:'sentry-csv:'+bundle.organization.slug,bytes:Buffer.from(
   'id,issue,project,timestamp,title\r\n1aaabbbbccccddddeeeeffff00001111,KILN-2,kiln,2026-11-29T22:00:00Z,Existing project\r\n')};
  const overlap=await json(app,'plan',occupiedCsv,{uploadId:await upload(app,occupiedCsv)});
  assert.ok(overlap.rejected.some(row=>row.kind==='projects'&&row.reason.includes('already present')));
  assert.equal(overlap.summary.created,0);
  await json(app,'cancel',occupiedCsv,{planId:overlap.planId});
  assert.equal(app.relay.length,0,'the move has sent no mail');
  const link=await requestMemberLink(app,native.email);
  assert.equal(await app.DB.prepare('SELECT 1 FROM oa_operators WHERE email=?').bind(native.email).first(),null);
  assert.equal(await app.DB.prepare('SELECT operator_id FROM spool_members WHERE id=?').bind(native.id).first('operator_id'),null);
  if(browser)await checkScreens(app,state,link);
  await finish(app,'undo',fixture,{planId:body.planId},'undone');
  const invalid=await app.request('/auth/confirm','POST',{token:link},{Cookie:''});
  assert.ok([400,403,404].includes(invalid.status),'undo invalidates the unconfirmed link');
  assert.ok(!invalid.headers.has('set-cookie'),'refused confirmation does not issue a session');
  await invalid.body?.cancel();
  assert.deepEqual(await snapshot(app),original);
  const moved=performance.now();
  assert.equal(app.relay.length,1,"only the person’s explicit sign-in request reached the recorder");

  await refusesEditedUndo(app);
  await catchesUpCommentedIssue(app);
  await refusesProjectKeyUndo(app);
  await app.adopt(undefined,{revoked:{agents:[],consents:[app.context.consent]}});
  assert.equal((await post(app,'status',fixture,{planId:body.planId})).status,401);
  await app.json('/api/imports/business','POST',{enabled:false});
  await app.adopt();
  assert.equal((await app.json('/api/imports/business')).enabled,false);
  assert.equal((await post(app,'status',fixture,{planId:body.planId})).status,200,'the owner’s off still shows how far an import came');
  const bring=async()=>{const answer=await post(app,'plan',fixture,{uploadId:randomUUID()});return [answer.status,answer.json.error];};
  assert.deepEqual(await bring(),[403,'imports_closed'],'the owner turned imports off');
  await app.json('/api/imports/business','POST',{enabled:true});
  assert.deepEqual(await bring(),[404,'upload_not_found'],'and on again');
  console.log(JSON.stringify({phase:'after',preview:Math.round(previewed-started),apply:Math.round(applied-previewed),
   rosterReplayUndo:Math.round(moved-started),directCsvRoundTrip:csvTime,roster:preview.roster,moveMail:0,signInRecorderMessages:app.relay.length}));
 }finally{await app.stop();}
}

/** Sentry names a client key by its public key, and a project can have several. */
function withSecondKey(capture) {
 const page=capture.collections.find(row=>row.kind==='keys').responses[0],keys=JSON.parse(page.body),sample=keys[0];
 const publicKey=name=>digest(name).slice(0,32);
 page.body=JSON.stringify(['Default','Second site'].map(name=>({...sample,id:publicKey(name),public:publicKey(name),name})));
 return capture;
}

async function refusesEditedUndo(app) {
 const fixture={...basic,namespace:'sentry-csv:cedar-edited'};
 const uploaded=await upload(app,fixture);
 const plan=await json(app,'plan',fixture,{uploadId:uploaded});
 const body={planId:plan.planId};
 await finish(app,'apply',fixture,{...body,reviewedFingerprint:plan.fingerprint},'completed');
 const issue=await app.DB.prepare("SELECT id,project,revision FROM issues WHERE algorithm='sentry-import-v1'").first();
 await app.json('/api/projects/'+issue.project+'/issues/'+issue.id,'PATCH',{state:'acknowledged',revision:issue.revision});
 const before=await snapshot(app);
 assert.deepEqual(await post(app,'undo',fixture,body),{status:409,json:{error:'native_edit_conflict'}});
 assert.equal((await json(app,'status',fixture,body)).job.state,'completed');
 assert.deepEqual(await snapshot(app),before);
}

/** An agent's newer CSV adds its event to an issue people only commented on; undo gives back the issue with its comment. */
async function catchesUpCommentedIssue(app) {
 const fixture={...basic,namespace:'sentry-csv:cedar-noted'};
 const first=await json(app,'plan',fixture,{uploadId:await upload(app,fixture)});
 await finish(app,'apply',fixture,{planId:first.planId,reviewedFingerprint:first.fingerprint},'completed');
 const project=await app.DB.prepare(`SELECT id FROM sentry_import_targets
  WHERE kind='project' AND json_extract(source,'$.organization')='cedar-noted'`).first('id');
 const issue=()=>app.DB.prepare('SELECT * FROM issues WHERE project=?').bind(project).first(), {id,revision}=await issue();
 assert.equal((await app.request(`/api/projects/${project}/issues/${id}/comments`,'POST',{body:'Seen by support',revision})).status,201);
 const before=await snapshot(app), noted=await issue();
 const newer={...fixture,bytes:Buffer.concat([basic.bytes,Buffer.from('3aaabbbbccccddddeeeeffff00001111,CHECKOUT-2,checkout,2026-11-29T23:30:00Z,Checkout again,production,error\r\n')])};
 const plan=await json(app,'plan',newer,{uploadId:await upload(app,newer),catchup:true}), body={planId:plan.planId};
 assert.deepEqual([plan.rejected,plan.kept],[[],[]]);
 await finish(app,'apply',newer,{...body,reviewedFingerprint:plan.fingerprint},'completed');
 const after=await issue();
 assert.equal(after.count,noted.count+1);assert.ok(after.revision>noted.revision);
 assert.equal(await app.DB.prepare('SELECT count(*) AS n FROM issue_comments WHERE issue=?').bind(id).first('n'),1);
 await finish(app,'undo',newer,body,'undone');
 assert.deepEqual(await snapshot(app),before);
}

async function refusesProjectKeyUndo(app) {
 const fixture={...basic,namespace:'sentry-csv:cedar-keyed'};
 const plan=await json(app,'plan',fixture,{uploadId:await upload(app,fixture)});
 const body={planId:plan.planId};
 await finish(app,'apply',fixture,{...body,reviewedFingerprint:plan.fingerprint},'completed');
 const project=await app.DB.prepare(`SELECT id FROM sentry_import_targets
  WHERE kind='project' AND json_extract(source,'$.organization')='cedar-keyed'`).first('id');
 const key=await app.request('/api/projects/'+project+'/keys','POST',{kind:'ingest',name:'Cutover'});
 assert.equal(key.status,201);
 await key.body?.cancel();
 const before=await snapshot(app);
 const keyCount=()=>app.DB.prepare('SELECT COUNT(*) AS n FROM credentials WHERE project=?').bind(project).first('n');
 assert.equal(await keyCount(),1);
 assert.deepEqual(await post(app,'undo',fixture,body),{status:409,json:{error:'native_edit_conflict'}});
 assert.equal((await json(app,'status',fixture,body)).job.state,'completed');
 assert.deepEqual(await snapshot(app),before);
 assert.equal(await keyCount(),1);
}

async function requestMemberLink(app,email) {
 const response=await app.request('/auth/magic-link','POST',{email},{Cookie:''});
 assert.equal(response.status,202);
 await response.body?.cancel();
 const message=app.relay.at(-1);
 assert.equal(message?.to,email);
 const token=/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/.exec(message.text)?.[1];
 assert.ok(token,'the recorder holds a native sign-in link');
 const preview=await app.request('/auth/confirm?token='+token,'GET',undefined,{Cookie:''});
 assert.equal(preview.status,200);
 await preview.body?.cancel();
 return token;
}

async function directCsv(app,original) {
 const started=performance.now();
 const directory=await mkdtemp(join(tmpdir(),'spool-sentry-csv-'));
 const file=join(directory,basic.name),tokenEnv='SPOOL_TEST_BUSINESS_IMPORT';
 const options=['--endpoint',app.origin,'--agent-token-env',tokenEnv,'--format','csv','--organization','cedar-events'];
 process.env[tokenEnv]=await app.token({scope:'spool:import'});
 try {
  await writeFile(file,basic.bytes,{mode:0o600});
  const csvPlan=await sentryImportCli(['dry-run',...options,'--file',file]);
  assert.equal(csvPlan.bundleSha256,digest(basic.bytes));
  assert.equal(csvPlan.counts.rejected,0);
  const args=[...options,'--plan',csvPlan.planId];
  await sentryImportCli(['apply',...args,'--fingerprint',csvPlan.fingerprint]);
  assert.equal((await sentryImportCli(['reconcile',...args])).ok,true);
  const csvState=await snapshot(app);
  assert.equal(csvState.issues.length-original.issues.length,1);
  assert.equal(csvState.events.length-original.events.length,2);
  await sentryImportCli(['undo',...args]);
  assert.deepEqual(await snapshot(app),original);
  assert.equal(app.relay.length,0);
  const elapsed=Math.round(performance.now()-started);
  console.log(`Direct Sentry CSV via the agent CLI reconciled and was undone in ${elapsed} ms`);
  return elapsed;
 }finally{
  delete process.env[tokenEnv];
  await rm(directory,{recursive:true,force:true});
 }
}

/** The same agent identity brings a Bugsnag organization, and takes it back. */
async function directBugsnag(app,original) {
 const directory=await mkdtemp(join(tmpdir(),'spool-bugsnag-agent-')),file=join(directory,'organization.json'),tokenEnv='SPOOL_TEST_BUSINESS_IMPORT';
 process.env[tokenEnv]=await app.token({scope:'spool:import'});
 const cli=(action,...args)=>bugsnagImportCli([action,'--endpoint',app.origin,'--agent-token-env',tokenEnv,...args]);
 try {
  const bundle=bugsnagFixture();
  await writeFile(file,JSON.stringify(bundle),{mode:0o600});
  const plan=await cli('dry-run','--file',file),args=['--organization',bundle.organization.id,'--plan',plan.planId];
  assert.equal(plan.counts.rejected,0);
  // The owner's list of agent work says why a step was refused.
  await assert.rejects(cli('reconcile',...args),error=>error.code==='import_not_completed');
  const refused=await app.DB.prepare("SELECT row FROM agent_door_audit WHERE json_extract(row,'$.tool')='spool.import.reconcile' AND json_extract(row,'$.outcome')='refused' ORDER BY sequence DESC LIMIT 1").first('row');
  assert.equal(JSON.parse(refused).code,'import_not_completed');
  // A policy that asks a person first opens one request for the reviewed import. An unused preview can still be given up.
  const allowed=autonomousPolicy(),asking={...allowed,rules:[{id:'standard',class:'standard',do:'autonomous'},{id:'rest',class:'*',do:'approval',approver:['sponsor'],wait:'P2D'}]};
  await app.adopt(asking);
  const held=async preview=>{
   let refused;
   await assert.rejects(cli('apply',...args,'--fingerprint',preview.fingerprint),error=>{refused=error;return error.code==='approval_required'&&error.message.includes(error.approval);});
   const id=refused.approval.slice((app.origin+'/agents/approvals/').length);
   // The refusal carries what the agent passes on to the owner's Business.
   assert.equal(refused.business_request?.arguments.id,id);
   assert.ok(refused.message.includes(JSON.stringify(refused.business_request.arguments)));
   return {id,...(await app.json('/agents/api/approvals/'+id)).approval};
  };
  const answer=(request,decision='approve')=>app.json(`/agents/api/approvals/${request.id}/${decision}`,'POST',{revision:request.revision,summary_sha256:request.summary_sha256});
  const first=await held(plan);
  assert.equal(first.summary.target.name,'Bugsnag '+bundle.organization.id);
  assert.equal(first.summary.items[0],'Bring in 2 errors with 2 saved occurrences, in 2 projects');
  assert.match(first.summary.text,/^Projects: Cedar .* and Cedar /);
  assert.match(first.summary.items[1],/details of your customers/);
  assert.equal(first.summary.text.split('\n')[1],'Can be read by Dana Engineer (owner)');
  assert.match(first.summary.items[2],/^No alert rule comes on/);
  assert.equal((await held(plan)).id,first.id,'Asking twice leaves one request');
  assert.deepEqual(await snapshot(app),original);
  await cli('undo',...args);
  bundle.collections.find(part=>part.kind==='errors'&&part.project==='web').pages[0].response[0].message='Checkout failed twice';
  await writeFile(file,JSON.stringify(bundle),{mode:0o600});
  const again=await cli('dry-run','--file',file);
  args[3]=again.planId;
  const second=await held(again);
  assert.notEqual(second.id,first.id,'A changed file is asked again');
  assert.equal((await answer(first)).approval.state,'refused','The request of a preview given up allows nothing');
  assert.deepEqual(await snapshot(app),original);
  assert.equal((await answer(second)).approval.state,'executed');
  assert.deepEqual(await snapshot(app),original,'The yes itself imports nothing');
  // Its page says what is still to come, and later that it has come.
  const page=async request=>{
   const html=await(await app.request('/agents/approvals/'+request.id)).text();
   assert.ok(!html.includes('Approved and done'));
   return html.match(/data-approval-state="executed"><strong>([^<]*)<\/strong>.*?<\/p><p data-import-progress="([a-z]+)">/).slice(1);
  };
  assert.deepEqual(await page(second),['Approved, import still to come','waiting']);
  assert.match(await(await app.request('/agents')).text(),/Allow an import of past errors<\/a><\/p><p class="meta">[^<]*Approved, import still to come/);
  // A changed policy voids the yes; the import is asked again under the new one. This one has a daily limit,
  // with room for the yes above, the one that follows and one more: a yes counts its import once, whatever the number of steps.
  const records=second.classes.find(item=>item.class==='sensitive').facts.measure;
  const limited={...asking,rules:[...asking.rules,{id:'records-over',class:'sensitive',do:'blocked'},{...asking.rules[1],id:'records',class:'sensitive',seed:'errors-workbench',max_per_day:3*records}]};
  // An import that began while other people could read these errors goes on under the yes to those who can now, and only under it.
  await app.DB.prepare("INSERT INTO ik_door_approvals(plan_id,approval_id,owner,approved_at,fingerprint,reviewer) SELECT ?,'business-effects:earlier-readers',email,?,?,'business-effects:earlier-readers' FROM oa_operators WHERE role='owner'").bind(again.planId,new Date().toISOString(),again.fingerprint).run();
  await app.adopt(allowed);
  await assert.rejects(cli('apply',...args,'--fingerprint',again.fingerprint),error=>error.code==='approval_mismatch');
  await app.adopt(limited);
  const third=await held(again);
  assert.notEqual(third.id,second.id);
  assert.deepEqual(await page(second),['Approved, but not imported','stopped']);
  assert.deepEqual(JSON.parse(await app.DB.prepare("SELECT json_extract(saved,'$.args.projects') FROM agent_door_approvals WHERE id=?").bind(third.id).first("json_extract(saved,'$.args.projects')")).length,2,'The request names its projects by their identifiers');
  await answer(third);
  // Someone who can read these errors since the yes is a new question, and it names them.
  await app.DB.prepare("INSERT INTO spool_members(id,organization,operator_id,email,name,role,state,version,created) SELECT 'late-reader',id,NULL,'mira.lund@harbour.example','Mira Lund','admin','active',1,? FROM spool_organizations LIMIT 1").bind(Date.now()).run();
  const wider=await held(again);
  assert.notEqual(wider.id,third.id);
  assert.equal(wider.summary.text.split('\n')[1],'Can be read by Dana Engineer (owner) and Mira Lund (mira.lund@harbour.example)');
  assert.deepEqual((await snapshot(app)).issues,original.issues);
  await app.DB.prepare("DELETE FROM spool_members WHERE id='late-reader'").run();
  assert.equal((await answer(wider)).approval.state,'refused','A request about other readers allows nothing');
  assert.equal((await cli('apply',...args,'--fingerprint',again.fingerprint)).job.state,'completed');
  const counted=await app.DB.prepare("SELECT sum(json_extract(c.value,'$.facts.measure')) total,(SELECT count(*) FROM agent_door_audit WHERE json_extract(row,'$.approval.id')=?1 AND json_extract(row,'$.tool')='spool.import.apply' AND json_extract(row,'$.outcome')='done') steps FROM agent_door_usage u,json_each(u.classes) c WHERE json_extract(c.value,'$.class')='sensitive'").bind(third.id).first();
  assert.deepEqual(await page(third),['Approved and imported','completed']);
  assert.ok(counted.steps>1,'The import ran in several steps');
  assert.equal(counted.total,2*records,'Two answers count twice, the steps under them nothing');
  assert.equal((await app.json('/agents/api/audit')).differs_from_policy,0);
  assert.equal((await app.DB.prepare("SELECT count(*) n FROM agent_door_approvals WHERE json_extract(saved,'$.tool')='spool.import.allow'").first()).n,4);
  const step=JSON.parse(await app.DB.prepare("SELECT row FROM agent_door_audit WHERE json_extract(row,'$.tool')='spool.import.apply' ORDER BY sequence DESC LIMIT 1").first('row'));
  assert.deepEqual([step.decision,step.outcome,step.approval.id],['approval','done',third.id],'Each step names the yes it runs under');
  await assert.rejects(cli('undo',...args),error=>error.code==='approval_required'&&!error.approval&&/Deleting information/.test(error.message));
  await app.adopt(allowed);
  assert.equal((await cli('reconcile',...args)).ok,true);
  const state=await snapshot(app);
  assert.equal(state.issues.length-original.issues.length,2);
  assert.equal(state.events.length-original.events.length,2);
  // The request for a newer file says how many errors are new and how many are only brought up to date.
  bundle.collections.find(part=>part.kind==='errors'&&part.project==='web').pages[0].response[0].message='Checkout failed three times';
  await writeFile(file,JSON.stringify(bundle),{mode:0o600});
  const newer=await cli('dry-run','--file',file,'--catchup'),imported=args[3];
  args[3]=newer.planId;
  await app.adopt(asking);
  assert.match((await held(newer)).summary.items[1],/^0 errors are new\. 1 error already here gets the newer state/);
  // Where the policy asks nobody but has a daily limit, the first step counts the import whole and the others nothing.
  const day=()=>app.DB.prepare("SELECT sum(json_extract(c.value,'$.facts.measure')) n FROM agent_door_usage u,json_each(u.classes) c WHERE json_extract(c.value,'$.class')='sensitive'").first('n');
  const before=await day();
  await app.adopt({...allowed,rules:[...allowed.rules,{id:'records-over',class:'sensitive',do:'blocked'},{id:'records',class:'sensitive',do:'autonomous',seed:'errors-workbench',max_per_day:before+records}]});
  for(let time=0;time<2;time++)assert.equal((await cli('apply',...args,'--fingerprint',newer.fingerprint)).job.state,'completed');
  assert.equal(await day(),before+records);
  await app.adopt(allowed);
  await cli('undo',...args);
  args[3]=imported;
  await cli('undo',...args);
  assert.deepEqual(await snapshot(app),original);
  assert.equal(app.relay.length,0);
  console.log('Bugsnag organization via the agent CLI reconciled and was undone');
 }finally{
  delete process.env[tokenEnv];
  await rm(directory,{recursive:true,force:true});
 }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
 await delegatedMove({before:process.argv.includes('--before'),browser:process.argv.includes('--browser')});
}
