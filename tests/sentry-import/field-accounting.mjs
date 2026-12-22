import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { sentryOrganization } from '../../scripts/fixtures/sentry-organization.mjs';
import { exportCapture } from '../../scripts/sentry-export.mjs';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';
import { importSource } from '../source-import.mjs';
import { archiveProjection } from '../archive.mjs';

// Independent traversal of the supplied API responses: never calls the product's enumerator or mapper.
function leaves(value,path='') {
 const entries=value&&typeof value==='object'?Object.entries(value):[];
 return entries.length?entries.flatMap(([key,v])=>leaves(v,path+'/'+key.replaceAll('~','~0').replaceAll('/','~1'))):[path];
}
// Schema-specific expectations are declared independently of the product's mapper.
function disposition(kind,path) {
 if(['members','ownership'].includes(kind))return 'rejected'; // These captures lack required source timestamps.
 if(['workflows','detectors'].includes(kind)&&['/id','/name'].includes(path))return 'mapped';
 if(kind==='workflows'&&(/^\/detectorIds\/0$/.test(path)||/^\/triggers\/conditions\/0\/(type|comparison|conditionResult)$/.test(path)))return 'transformed';
 if(kind==='detectors'&&(/^\/dataSources\/0\/queryObj\/snubaQuery\/(aggregate|dataset|eventTypes\/0|environment|query|timeWindow)$/.test(path)||/^\/conditionGroup\/conditions\/0\/(type|comparison|conditionResult)$/.test(path)))return 'transformed';
 if(kind==='teams'&&['/id','/slug','/name'].includes(path))return 'mapped';
 if(kind==='teams'&&path==='/dateCreated'||kind==='projects'&&/^\/teams\/\d+\/(id|slug)$/.test(path))return 'transformed';
 if(kind==='keys'&&['/public','/secret','/dsn/secret','/dsn/cdn'].includes(path))return 'redacted';
 const exact={projects:['/id','/slug','/platform'],releases:['/version'],issues:['/id','/shortId','/count']};
 const converted={projects:['/name','/dateCreated'],releases:['/dateCreated'],issues:['/title','/status','/firstSeen','/lastSeen','/userCount','/assignedTo/name','/assignedTo/type','/priority'],events:['/eventID','/groupID','/platform','/dist','/environment','/release/version','/dateCreated','/entries/0/type','/entries/0/data/values/1/type','/entries/0/data/values/1/value','/entries/1/type']};
 if(exact[kind]?.includes(path))return 'mapped';
 if(converted[kind]?.includes(path))return 'transformed';
 if(kind==='releases'&&/^\/projects\/\d+\/slug$/.test(path))return 'mapped';
 if(kind==='events'&&/^\/tags\/\d+\/(key|value)$/.test(path))return 'transformed';
 if(kind==='events'&&(/^\/entries\/0\/data\/values\/1\/stacktrace\/frames\/0\/(filename|lineNo|colNo|function)$/.test(path)||/^\/entries\/1\/data\/values\/0\/(type|category|message|data\/(method|status_code))$/.test(path)))return 'transformed';
 return 'unmapped';
}
async function mappingCompatibility() {
 const {sentryFieldAccounting,mappingVersion}=await importSource(new URL('../../src/domain/sentry-import/source.ts',import.meta.url));
 const issue={id:'i1',userCount:'9',assignedTo:{type:'user',name:'Astrid Example'}};
 const history=version=>sentryFieldAccounting('issues',issue,undefined,version);
 for(const path of ['/assignedTo/name','/userCount']){
  assert.equal(history('spool-sentry-org-v6').find(f=>f.path===path).disposition,'unmapped','original receipt keeps its mapping');
  assert.equal(history(mappingVersion).find(f=>f.path===path).disposition,'transformed');
 }
 const decided={id:'i2',priority:'low',status:'ignored',substatus:'archived_until_condition_met',statusDetails:{ignoreUntil:'2026-12-23T09:00:00Z'}};
 for(const path of ['/priority','/statusDetails/ignoreUntil']){
  assert.equal(sentryFieldAccounting('issues',decided,undefined,'spool-sentry-org-v8').find(f=>f.path===path).disposition,'unmapped','a saved plan keeps its own account');
  assert.equal(sentryFieldAccounting('issues',decided,undefined,mappingVersion).find(f=>f.path===path).disposition,'transformed');
 }
 assert.equal(sentryFieldAccounting('issues',decided,undefined,mappingVersion).find(f=>f.path==='/substatus').disposition,'unmapped','a field the decision did not use is not claimed');
 const {apiEvent}=await importSource(new URL('../../src/domain/sentry-import/event.ts',import.meta.url));
 const event={eventID:'1'.repeat(32),dateCreated:'2026-12-01T12:00:00Z',entries:[],message:'A synthetic warning',
  tags:[{key:'level',value:'warning'},{key:'sentry:user',value:'internal-person-42'}]};
 assert.equal(apiEvent(event).event.sentry.tags.level,'warning','native defaults cannot overwrite captured severity');
 assert.equal(apiEvent(event).event.sentry.tags['sentry:user'],undefined,'reserved identity tags stay out of native evidence');
 assert.throws(()=>apiEvent({...event,level:'error'}),/Conflicting exported level/);
 const {memberIdentity,sourceAllowsInvitation}=await importSource(new URL('../../src/domain/members/import-model.ts',import.meta.url));
 const member={email:'person@example.org',name:'Person',pending:false,expired:false,orgRole:'member',dateCreated:'2026-12-01T12:00:00Z',
  user:{id:'42',isActive:true,isSuspended:false,isManaged:false,emails:[{email:'person@example.org',is_verified:true}]}};
 assert.equal(memberIdentity(member).directoryEligible,true);
 for(const emails of [[],[{email:'someone-else@example.org',is_verified:true}],[{email:member.email,is_verified:false}]]){
  assert.equal(memberIdentity({...member,user:{...member.user,emails}}).directoryEligible,false);
 }
 const suspended=memberIdentity({...member,pending:true,user:{...member.user,isSuspended:true}});
 assert.equal(suspended.sourceState,'suspended');
 assert.equal(sourceAllowsInvitation(suspended.sourceState),false);
}
export async function fieldAccounting({origin,cookie,scratch,json,req}) {
 await mappingCompatibility();
 const receipt=[];
 for(const profile of ['baseline','scaled']) {
  const capture=sentryOrganization(profile),{bundle,receipt:acquisition}=exportCapture(capture);
  const path=join(scratch,`documented-${profile}.json`);await writeFile(path,JSON.stringify(bundle),{mode:0o600});
  const client=sentryDoorClient({endpoint:origin,cookie,organization:bundle.organization.slug});
  const before=await archiveProjection(await req('/api/archive'));
  const planned=await client.plan(await readFile(path));
  assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,before.data,'documented-schema review has no native effect');
  const facts=planned.sentry;
  assert.ok(facts,'owner plan exposes source accounting');
  assert.equal(facts.rules.sourceDefinitions,2,'the workflow and its linked monitor are accounted for');
  assert.equal(facts.rules.created,0);
  assert.equal(facts.rules.items.length,1,'a referenced monitor does not create a duplicate rule proposal');
  assert.equal(facts.rules.items[0].state,'proposed');
  assert.equal(new Set(acquisition.inventory.map(row=>row.family)).size,8);
  assert.deepEqual(facts.capture, bundle.capture);
  console.log(`Sentry accounting ${profile}: planned ${planned.counts.input} records, ${facts.fields.length} field dispositions.`);
  assert.equal(planned.counts.duplicates,1);
  assert.equal(planned.counts.rejected,2,'member and ownership captures without source timestamps remain rejected, never invented');
  if(profile==='scaled')assert.ok(planned.counts.input>500,'scaled graph passes the former 500-record fence');
  const seen=new Set();let unique=0;
  for(const collection of bundle.collections)for(const page of collection.pages)for(const data of page.response) {
   const id=collection.kind==='ownership'?collection.project:collection.kind==='releases'?data.version:collection.kind==='events'?data.eventID:data.id;
   const sourceId=JSON.stringify([bundle.organization.slug,collection.project,id]),key=JSON.stringify([collection.kind,sourceId]);
   if(seen.has(key))continue;seen.add(key);unique++;
   const actual=facts.fields.filter(row=>row.kind===collection.kind&&row.sourceId===sourceId);
   assert.deepEqual(actual.map(row=>row.path).sort(),leaves(data).sort(),'every independent actual scalar/empty container has exactly one disposition');
   assert.ok(actual.every(row=>row.reason&&row.location&&Number.isSafeInteger(row.bytes)));
   for(const row of actual)assert.equal(row.disposition,disposition(collection.kind,row.path),`${collection.kind} ${row.path}: independent schema disposition`);
   if(!['projects','issues','events','releases','teams','members','ownership','workflows','detectors'].includes(collection.kind))assert.ok(actual.every(row=>['unmapped','redacted'].includes(row.disposition)),'unsupported families never claim native mapping');
  }
  assert.equal(unique+1,planned.counts.unique);
  const events=facts.fields.filter(row=>row.kind==='events');
  assert.ok(events.some(row=>row.path==='/entries/0/data/values/0/type'&&row.disposition==='unmapped'),'earlier exception is explicitly lost');
  assert.ok(events.some(row=>row.path==='/entries/0/data/values/1/stacktrace/frames/0/lineNo'&&row.disposition==='transformed'),'the stack Sentry shows is the one carried');
  assert.ok(events.some(row=>row.path==='/entries/0/data/values/1/rawStacktrace/frames/0/lineNo'&&row.disposition==='unmapped'),'unused raw coordinates are named');
  assert.ok(facts.arrays.some(row=>row.path==='/entries/0/data/values'&&row.omitted.includes(0)),'array loss lists the exact earlier exception index');
  assert.equal(facts.loaders.length,1);assert.equal(facts.loaders[0].replacementScriptTag,null);assert.match(facts.loaders[0].reason,/No key was minted/);
  assert.equal(facts.loaders[0].settings.rateLimit.count,37);
  const args={planId:planned.planId,reviewedFingerprint:planned.fingerprint};
  // Invoke one batch directly, then reopen status and resume through the public client.
  const first=await client.call('apply',args);
  assert.ok(['applying','completed'].includes(first.job.state));
  if(profile==='scaled')assert.equal(first.job.state,'applying','large apply really pauses at a bounded prefix');
  const resumed=sentryDoorClient({endpoint:origin,cookie,organization:bundle.organization.slug});
  assert.equal((await resumed.status(planned.planId)).job.id,first.job.id);
  const applied=await resumed.apply(planned.planId,planned.fingerprint);assert.equal(applied.job.state,'completed');
  const report=await resumed.reconcile(planned.planId);assert.equal(report.ok,true);
  assert.equal(report.sentry.rules.pending,1,'import creates a pending proposal');
  assert.equal(report.sentry.rules.created,0);
  const history=(await json('/api/imports/business?pages=1')).history.find(row=>row.planId===planned.planId);
  assert.deepEqual(history.sentry.rules,report.sentry.rules,'the owner history and reconciliation expose the same approval state');
  assert.equal(report.sentry.sourcePayloadBytes,facts.sourcePayloadBytes);
  assert.equal(report.sentry.byteLedger.reduce((n,r)=>n+r.sourceBytes,0),report.sentry.sourcePayloadBytes);
  assert.equal(report.sentry.byteLedger.reduce((n,r)=>n+r.nativeBytes,0),report.sentry.nativeBytes);
  for(const row of report.sentry.byteLedger)assert.equal(row.difference,row.sourceBytes-row.nativeBytes);
  assert.ok(report.sentry.nativeBytes>0);assert.notEqual(report.sentry.nativeBytes,report.sentry.sourcePayloadBytes);
  const count=new Set(capture.collections.find(c=>c.kind==='issues').responses.flatMap(p=>JSON.parse(p.body)).map(row=>row.id)).size;
  const kinds={project:1,release:1,issue:count,event:count,'import-proposal':2};
  assert.deepEqual(report.counts.byKind,kinds);
  const full=await archiveProjection(await req('/api/archive'));
  const imported=full.data.projects.find(p=>p.name==='Checkout 猫 café');assert.ok(imported);
  const nativeRulesBefore=before.data.alert_rules.filter(row=>row.project===imported.id).length;
  assert.equal(nativeRulesBefore,0,'the destination project starts without native alert rules');
  const nativeRules=await json(`/api/projects/${imported.id}/alerting/rules`);
  assert.deepEqual(nativeRules,[],'retained source definitions create no executable native rules');
  assert.deepEqual(await json(`/api/projects/${imported.id}/keys`),[],'source keys never become native authority');
  const issue=(await json(`/api/projects/${imported.id}/issues`))[0];
  const packet=await json(`/api/projects/${imported.id}/issues/${issue.id}/packet`);
  assert.deepEqual(packet.events[0].event.frames[0],{file:'src/original.ts',line:3,column:1,function:'original'},'the reported source-mapped coordinates actually reach native evidence');
  // Byte-identical reviewed apply is idempotent; a catch-up of exact source adds no rows.
  assert.equal((await resumed.apply(planned.planId,planned.fingerprint)).job.id,first.job.id);
  const same=await resumed.plan(await readFile(path),{catchup:true});
  assert.equal(same.summary.created,0);assert.equal(same.summary.updated,0);
  await resumed.apply(same.planId,same.fingerprint);
  assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,full.data,'exact re-import preserves native rows and provenance');
  await resumed.undo(same.planId);await resumed.undo(planned.planId);
  assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,before.data,'newest-first undo exactly restores populated native state');
  if(process.env.SPOOL_IMPORT_RECEIPT)await writeFile(join(dirname(process.env.SPOOL_IMPORT_RECEIPT),`${profile}-accounting.json`),JSON.stringify(report.sentry,null,2)+'\n');
  receipt.push({profile,sourceRuleDefinitions:report.sentry.rules.sourceDefinitions,nativeAlertRulesBefore:nativeRulesBefore,nativeAlertRules:nativeRules.length,ruleReceipt:report.sentry.rules,sourceRecords:planned.counts.input,unique:planned.counts.unique,duplicates:planned.counts.duplicates,fields:facts.fields.length,arrays:facts.arrays.length,sourceBytes:acquisition.sourceBytes,bundleBytes:acquisition.bundleBytes,sourcePayloadBytes:facts.sourcePayloadBytes,nativeBytes:report.sentry.nativeBytes,byKind:kinds,interrupted:first.job.state==='applying',reconciled:report.ok});
 }
 // Refusals report every actual field of a rejected record without reflecting its values.
 const {bundle}=exportCapture(sentryOrganization());
 bundle.collections.find(c=>c.kind==='issues').pages[0].response[0].status='unsupported';delete bundle.capture;
 const client=sentryDoorClient({endpoint:origin,cookie,organization:bundle.organization.slug});
 // Change the overlapping duplicate too, keeping this a state rejection rather than a duplicate conflict.
 const rows=bundle.collections.find(c=>c.kind==='issues').pages[0].response;rows.at(-1).status='unsupported';
 const rejected=await client.plan(Buffer.from(JSON.stringify(bundle)));
 assert.ok(rejected.counts.rejected>0);
 const fields=rejected.sentry.fields.filter(row=>row.kind==='issues'&&row.sourceId.endsWith('"synthetic-issue-0"]'));
 assert.ok(fields.length&&fields.every(row=>row.disposition==='rejected'));
 assert.equal((await client.call('undo',{planId:rejected.planId})).state,'cancelled');
 const beforeRefusals=(await archiveProjection(await req('/api/archive'))).data;
 const conflict=structuredClone(bundle);conflict.collections.find(c=>c.kind==='issues').pages[0].response.at(-1).title='Conflicting duplicate';
 await assert.rejects(client.plan(Buffer.from(JSON.stringify(conflict))),error=>error.status===422&&error.code==='source_duplicate_source_conflict');
 const overflow=structuredClone(bundle),issueCollection=overflow.collections.find(c=>c.kind==='issues');
 issueCollection.pages=[{cursor:null,nextCursor:null,response:Array.from({length:1001},(_,i)=>({...rows[0],id:`synthetic-overflow-${i}`}))}];
 await assert.rejects(client.plan(Buffer.from(JSON.stringify(overflow))),error=>error.status===413&&error.code==='source_record_limit');
 const malformed=exportCapture(sentryOrganization()).bundle;delete malformed.capture;
 const malformedEvent=malformed.collections.find(c=>c.kind==='events').pages[0].response[0];
 malformedEvent.entries[0].data.values=[null];
 const malformedPlan=await client.plan(Buffer.from(JSON.stringify(malformed)));
 const malformedFields=malformedPlan.sentry.fields.filter(row=>row.kind==='events'&&row.sourceId.endsWith('"00000000000000000000000000000000"]'));
 assert.ok(malformedFields.length&&malformedFields.every(row=>row.disposition==='rejected'),'malformed rejected events still have a complete readable ledger');
 assert.equal((await client.call('undo',{planId:malformedPlan.planId})).state,'cancelled');
 const deepStack=exportCapture(sentryOrganization()).bundle;delete deepStack.capture;
 const event=deepStack.collections.find(c=>c.kind==='events').pages[0].response[0];
 const frame=event.entries[0].data.values[1].stacktrace.frames[0];
 event.entries[0].data.values[1].stacktrace.frames=Array.from({length:1002},(_,i)=>({...frame,lineNo:i+1}));
 const trimmed=await client.plan(Buffer.from(JSON.stringify(deepStack)));
 const omissions=trimmed.sentry.arrays.find(row=>row.sourceId.endsWith('"00000000000000000000000000000000"]')&&row.path==='/entries/0/data/values/1/stacktrace/frames');
 assert.deepEqual(omissions.omitted,[500,501],'middle-frame loss names every omitted array element');
 assert.equal((await client.call('undo',{planId:trimmed.planId})).state,'cancelled');
 assert.deepEqual((await archiveProjection(await req('/api/archive'))).data,beforeRefusals,'duplicate, quota and stack review paths preserve native state');
 console.log('Sentry fieldAccounting: complete independent path/array oracle, eight-family inventory, loader refusal, >500-record pause/resume, reconcile, exact re-import and undo passed.');
 if(process.env.SPOOL_IMPORT_RECEIPT)await writeFile(process.env.SPOOL_IMPORT_RECEIPT,JSON.stringify({synthetic:true,test:'fieldAccounting',profiles:receipt},null,2)+'\n');
 return receipt;
}
