// Run with the .55 and .56 emitted Worker configs. Optional third argument
// measures a retained review build against the same populated D1.
import assert from 'node:assert/strict';
import {upgradeFixture} from './upgrade-accounting-fixture.mjs';
import {meteredDatabase} from './d1-meter.mjs';
const [firstBuild,secondBuild,comparison,through="60"]=process.argv.slice(2);
assert.ok(["17","60"].includes(through));
assert.ok(firstBuild && secondBuild);
const current='dist/server/wrangler.json';
const migrations=['0127_import_lineage_records.sql','0128_import_record_verification.sql'];
const {app,owner,agent,grant,client,bundle,native,heads}=await upgradeFixture(firstBuild,{meterDatabase:meteredDatabase,deferImportMigrations:migrations});
const c=client(owner);
async function measured(action,input,label) {
 const res=await owner(action,input,{'X-Import-Report-Pages':'1'});
 const metrics=JSON.parse(res.headers.get('X-Fixture-D1')),body=await res.json();
 assert.ok(metrics.statements>0,'the emitted console D1 binding was measured');
 console.log(label,res.status,JSON.stringify(metrics),body.error??'ok');
 return {body,metrics,status:res.status};
}
async function sample(id,label) {
 const page=await measured('reconcile',{planId:id},label+' first');
 assert.equal(page.status,200);assert.equal(page.body.sourceIds.length,80);
 const next=await measured('reconcile',{planId:id,cursor:page.body.cursor},label+' continuation');
 assert.equal(next.status,200);assert.equal(next.body.sourceIds.length,80);
 return {page,next};
}
const ids=[];
async function add(depth) {
 // Disjoint six-letter project slugs and two alternating annotation cohorts.
 const slug='p'+String(depth).padStart(3,'0'),raw=JSON.parse(bundle([slug],398,depth%2*398));
 for(const note of raw.collections.at(-1).pages[0].response)note.text='Synthetic import annotation. '.repeat(65);
 const data=Buffer.from(JSON.stringify(raw));
 const {uploadId}=await c.upload(data);
 const proposal=await c.call('plan',{uploadId,...depth>1?{catchup:true}:{}});
 const result=await c.apply(proposal.planId,proposal.fingerprint);assert.equal(result.job.state,'completed');
 ids[depth]=proposal.planId;
}
try {
 await add(1);await app.applyImportMigration(migrations[0]);await app.restart(secondBuild);
 await add(2);await app.applyImportMigration(migrations[1]);await app.restart(current);
 for(let depth=3;depth<=Number(through);depth++) {
  await add(depth);
  if(depth%5===0)console.log('depth',depth);
  if(![17,60].includes(depth))continue;
  const id=ids[depth],before=await native();
  assert.equal(before.projectIds.length,depth);
  const bytes=await app.DB.prepare('SELECT SUM(length(CAST(body AS BLOB))) AS bytes FROM ik_door_plan_chunks WHERE plan_id=?').bind(id).first();
  console.log('depth',depth,'layer bytes',bytes.bytes,'native',depth,before.bytes);
  if(comparison) {
   await app.withRetainedBuild(comparison,current,async()=>{
    const first=await measured('reconcile',{planId:id},'prior '+depth+' first');
    if(first.body.cursor)await measured('reconcile',{planId:id,cursor:first.body.cursor},'prior '+depth+' continuation');
    const undo=await measured('undo',{planId:id},'prior '+depth+' undo');
    const state=await heads(),after=await native();
    console.log('prior undo publication',depth,undo.status,'head points to predecessor',state.head_id===ids[depth-1],
     'record head points to predecessor',state.record_head===ids[depth-1],'native projects',after.projectIds.length);
   });
  }
  if(depth===17) {
   const disabled=await app.json('/api/imports/business','POST',{enabled:false});
   assert.equal(disabled.enabled,false);assert.equal(disabled.historyError,'import_report_client_upgrade_required');
   assert.equal((await app.json('/api/imports/business?pages=1','POST',{enabled:true})).enabled,true);
  }
  const status=await measured('status',{planId:id},'corrected '+depth+' status');
  assert.deepEqual(status.body.projectIds,before.projectIds);
  const history=await app.request('/api/imports/business?pages=1'),historyBody=await history.json();
  assert.equal(history.status,200);assert.equal(historyBody.history.length,2);assert.ok(historyBody.historyCursor);
  assert.deepEqual(historyBody.history[0].projectIds,before.projectIds);
  const refused=await app.request('/api/imports/business?cursor='+encodeURIComponent(historyBody.historyCursor));
  assert.equal(refused.status,409);assert.equal((await refused.json()).error,'import_report_client_upgrade_required');
  console.log('corrected',depth,'history first',history.headers.get('X-Fixture-D1'));
  const older=await app.request('/api/imports/business?pages=1&cursor='+encodeURIComponent(historyBody.historyCursor));
  assert.equal(older.status,200);console.log('corrected',depth,'history continuation',older.headers.get('X-Fixture-D1'));
  await older.body.cancel();
  const {page,next}=await sample(id,'corrected '+depth);
  assert.ok(page.metrics.bytes<12*1024*1024);
  assert.ok(next.metrics.bytes>0 && next.metrics.bytes<100_000);
  assert.ok(next.metrics.statements<100);
  assert.equal(page.body.recordTotal,1+depth+796);
  const report=await c.reconcile(id);
  assert.equal(report.ok,true);assert.equal(report.counts.sourceRecords,page.body.recordTotal);
  assert.deepEqual(report.projectIds,before.projectIds);assert.equal(report.sentry.nativeBytes,before.bytes);
  const [same,nextAgain]=await Promise.all([c.call('reconcile',{planId:id,cursor:page.body.cursor}),c.call('reconcile',{planId:id,cursor:page.body.cursor})]);
  assert.deepEqual(same.sourceIds,nextAgain.sourceIds);
  const undo=await measured('undo',{planId:id},'corrected '+depth+' undo');
  assert.ok(undo.metrics.bytes<24*1024*1024);assert.equal(undo.status,200);assert.equal(undo.body.job.state,'undone');
  assert.deepEqual(await heads(),{head_id:ids[depth-1],record_head:ids[depth-1],pending_id:null});
  assert.equal((await c.undo(id)).job.state,'undone');
  const prior=await c.reconcile(ids[depth-1]),restored=await native();
  assert.equal(restored.projectIds.length,depth-1);assert.deepEqual(prior.projectIds,restored.projectIds);
  assert.equal(prior.sentry.nativeBytes,restored.bytes);
  const {uploadId}=await c.upload(bundle(['omit']));
  const omissions=await measured('plan',{uploadId,catchup:true},'corrected '+depth+' omission first');
  const tail=await measured('plan',{planId:omissions.body.planId,goneCursor:omissions.body.goneCursor},'corrected '+depth+' omission continuation');
  assert.equal(tail.status,200);assert.equal(tail.body.gone.length,80);assert.ok(tail.metrics.bytes<500_000);
  // Building sixty real layers can outlast the fixture's signed policy.
  // Renew through the normal Business door before measuring the paired agent.
  await app.adopt();
  for(const mount of [agent,grant]) {
   const response=await mount('plan',{planId:omissions.body.planId,goneCursor:omissions.body.goneCursor},{'X-Import-Report-Pages':'1'});
   const count=JSON.parse(response.headers.get('X-Fixture-D1'));
   const payload=await response.json();
   assert.equal(response.status,200,payload.error);assert.equal(payload.gone.length,80);
   assert.ok(count.bytes>0 && count.bytes<500_000);console.log('omission continuation',depth,mount.name,count.bytes);
  }
  await c.undo(omissions.body.planId);
  console.log('Corrected Undo native rows',depth,':',before.projectIds.length,before.bytes,'to',restored.projectIds.length,restored.bytes);
  if(depth<Number(through))await add(depth);
 }
} finally {await app.stop();}
