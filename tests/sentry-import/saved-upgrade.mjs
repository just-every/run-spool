// Supply the emitted v0.7.56 Worker. An optional second path exercises an
// intermediate build against the same local D1 before upgrading to this tree.
import assert from 'node:assert/strict';
import { upgradeFixture, refusal } from './upgrade-accounting-fixture.mjs';

const [released,intermediate]=process.argv.slice(2),current='dist/server/wrangler.json';
assert.ok(released,'Supply the released v0.7.56 Worker config');
const {app,owner,agent,grant,historyUndo,business,client,bundle,heads,native,facts}=await upgradeFixture(released);
const operator=client(owner), paged={'X-Import-Report-Pages':'1'};
const mounts=[owner,agent,grant];
const undoRoutes=[...mounts,historyUndo];
const upgrade=()=>app.restart(current);
async function apply(route,bytes,catchup=true) {
 const c=client(route),plan=await c.plan(bytes,{catchup});
 assert.equal((await c.apply(plan.planId,plan.fingerprint)).job.state,'completed');
 return plan.planId;
}
async function prepare(bytes) {
 const {uploadId}=await operator.upload(bytes),input={uploadId,catchup:true};
 return {input,preview:await operator.call('plan',input)};
}
async function guardedUndo(planId,error) {
 const state=async()=>({heads:await heads(),native:await native(),job:await app.DB.prepare(
  'SELECT state,checkpoint,fence FROM ik_jobs WHERE operation_key=?').bind('door:'+planId).first()});
 const before=await state();
 for(const route of undoRoutes) {
  await refusal(await route('undo',{planId}),error);
  assert.deepEqual(await state(),before);
 }
}
try {
 const baseline=await apply(owner,bundle([]),false);
 const first=await apply(owner,bundle(['aaaa']));
 const second=await apply(owner,bundle(['bbbb'],78));
 if(intermediate)await app.restart(intermediate);
 const indexedPage=await operator.call('reconcile',{planId:second});
 assert.equal(indexedPage.sourceIds.length,80);
 await upgrade();
 const indexedTail=await operator.call('reconcile',{planId:second,cursor:indexedPage.cursor});
 assert.equal(indexedTail.cursor,undefined);
 assert.equal(new Set([...indexedPage.sourceIds,...indexedTail.sourceIds].map(r=>JSON.stringify([r.kind,r.sourceId]))).size,81);
 await app.restart(released);
 const third=await apply(grant,bundle(['cccc'],78));
 // The released legacy snapshot inherited bbbb and 78 notes, and missed aaaa.
 const same=bundle(['cccc','bbbb'],78),zero=await prepare(same);
 assert.equal(zero.preview.summary.gone,0);
 await upgrade();
 for(const mount of mounts) {
  const plan=await client(mount).plan(same,{catchup:true});
  assert.equal(plan.planId,zero.preview.planId);assert.equal(plan.summary.gone,1);
  assert.equal(plan.differences.gone.length,1);
 }
 await operator.undo(zero.preview.planId);
 await app.restart(released);
 const next=bundle(['dddd'],90,78),saved=await prepare(next);
 assert.equal(saved.preview.summary.gone,80);
 await upgrade();
 for(const mount of mounts) {
  await refusal(await mount('plan',saved.input),'import_report_client_upgrade_required');
  const firstPage=await client(mount).call('plan',saved.input);
  assert.equal(firstPage.summary.gone,81);assert.equal(firstPage.differences.gone.length,80);
  const continuation={planId:firstPage.planId,goneCursor:firstPage.goneCursor};
  await refusal(await mount('plan',continuation),'import_report_client_upgrade_required');
  const tail=await client(mount).call('plan',continuation);
  assert.equal(tail.gone.length,1);assert.equal(tail.goneCursor,undefined);
  const cli=await client(mount).plan(next,{catchup:true});
  assert.equal(cli.planId,saved.preview.planId);assert.equal(new Set(cli.differences.gone).size,81);
 }
 console.log('Saved previews across three mounts: 0 -> 1 and 80 -> 81 omissions (80 + 1).');
 // Cover both sides of the restart at apply, then ask the released Worker
 // for a real in-flight cursor against the same populated database.
 if(!intermediate)await app.restart(released);
 const fourth=saved.preview.planId;
 assert.equal((await operator.apply(fourth,saved.preview.fingerprint)).job.state,'completed');
 if(intermediate)await app.restart(released);
 const old=await operator.call('reconcile',{planId:fourth});
 assert.equal(old.sourceIds.length,80);assert.ok(old.cursor);
 const cursors=new Set([old.cursor]);
 if(intermediate) {
  await app.restart(intermediate);
  const prior=await operator.call('reconcile',{planId:fourth});
  assert.ok(prior.cursor);cursors.add(prior.cursor);
 }
 await upgrade();
 for(const mount of mounts) {
  for(const cursor of cursors)await refusal(await mount('reconcile',{planId:fourth,cursor},paged),'import_report_restart_required');
  const firstPage=await client(mount).call('reconcile',{planId:fourth});
  await refusal(await mount('reconcile',{planId:fourth,cursor:firstPage.cursor}),'import_report_client_upgrade_required');
  const fresh=await client(mount).reconcile(fourth);
  assert.equal(fresh.counts.sourceRecords,173);
 }
 await facts(fourth,173,4);
 for(const read of [(await app.json(business)).history.find(r=>r.planId===third),await operator.status(third)])assert.equal(read.undo.available,false);
 await refusal(await owner('undo',{planId:third}),'import_superseded');

 let db=app.DB;
 await db.prepare('UPDATE ik_door_plans SET record_total=record_total-1 WHERE id=?').bind(fourth).run();
 const recalculated=await operator.reconcile(fourth);
 assert.equal(recalculated.counts.sourceRecords,173);
 assert.equal((await db.prepare('SELECT record_total FROM ik_door_plans WHERE id=?').bind(fourth).first()).record_total,173);
 const inherited=await db.prepare("SELECT * FROM ik_door_records WHERE plan_id=? AND json_array_length(body,'$.targets')>0").bind(first).first();
 await db.prepare("UPDATE ik_door_records SET body=json_set(body,'$.targets',json('[]')) WHERE plan_id=? AND ordinal=?").bind(first,inherited.ordinal).run();
 for(const action of ['status','reconcile'])await refusal(await owner(action,{planId:fourth},paged),'import_lineage_incomplete');
 await refusal(await app.request(business),'import_lineage_incomplete');
 await guardedUndo(fourth,'import_lineage_incomplete');
 await db.prepare('UPDATE ik_door_records SET body=? WHERE plan_id=? AND ordinal=?').bind(inherited.body,first,inherited.ordinal).run();

 const more=await prepare(bundle(['eeee'],1));
 assert.equal(more.preview.summary.gone,171);
 for(const mount of mounts) {
  const page=await client(mount).call('plan',more.input),sizes=[page.differences.gone.length];
  const omitted=[...page.differences.gone];
  for(let cursor=page.goneCursor;cursor;) {
   const input={planId:page.planId,goneCursor:cursor};
   await refusal(await mount('plan',input),'import_report_client_upgrade_required');
   const tail=await client(mount).call('plan',input);
   sizes.push(tail.gone.length);omitted.push(...tail.gone);cursor=tail.goneCursor;
  }
  assert.deepEqual(sizes,[80,80,11]);assert.equal(new Set(omitted).size,171);
 }
 const fifth=more.preview.planId;
 assert.equal((await operator.apply(fifth,more.preview.fingerprint)).job.state,'completed');
 await facts(fifth,174,5);
 const live=await db.prepare('SELECT * FROM ik_door_live_records WHERE plan_id=? AND record_key=?').bind(first,inherited.record_key).first();
 assert.ok(live,'the newer catch-up rebuilt the inherited live entry');
 await db.prepare('DELETE FROM ik_door_live_records WHERE installation_id=? AND namespace=? AND record_key=?').bind(live.installation_id,live.namespace,live.record_key).run();
 await guardedUndo(fifth,'import_lineage_incomplete');
 const fields=Object.keys(live);
 await db.prepare(`INSERT INTO ik_door_live_records(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`).bind(...Object.values(live)).run();

 for(const [id,previous,records,projects] of [[fifth,fourth,173,4],[fourth,third,82,3],[third,second,81,2]]) {
  assert.equal((await operator.undo(id)).job.state,'undone');
  assert.deepEqual(await heads(),{head_id:previous,record_head:previous,pending_id:null});
  await facts(previous,records,projects);
  if(previous===third) {
   await app.restart(released);
   const rollback=await operator.plan(bundle(['roll']),{catchup:true});
   assert.equal(rollback.summary.gone,81);assert.equal(new Set(rollback.differences.gone).size,81);
   console.log('Retained .56 fresh preview after Undo: 81 advertised, 81 distinct omissions.');
   await operator.undo(rollback.planId);
   await upgrade();db=app.DB;
  }
 }
 const pair=await apply(owner,bundle(['ffff','gggg']));
 await facts(pair,83,4);
 const chunk=await db.prepare('SELECT ordinal,body FROM ik_door_plan_chunks WHERE plan_id=? AND ordinal=1').bind(second).first();
 assert.ok(chunk,'ordinary multi-chunk predecessor');
 console.log('Predecessor snapshot chunks:',(await db.prepare('SELECT COUNT(*) AS n FROM ik_door_plan_chunks WHERE plan_id=?').bind(second).first()).n);
 await db.prepare('DELETE FROM ik_door_plan_chunks WHERE plan_id=? AND ordinal=?').bind(second,chunk.ordinal).run();
 await refusal(await app.request(business),'plan_custody_mismatch');
 await guardedUndo(pair,'plan_custody_mismatch');
 await db.prepare('INSERT INTO ik_door_plan_chunks(plan_id,ordinal,body) VALUES(?,?,?)').bind(second,chunk.ordinal,chunk.body).run();

 await operator.undo(pair);
 assert.deepEqual(await heads(),{head_id:second,record_head:second,pending_id:null});
 await facts(second,81,2);
 const simultaneous=await Promise.all([owner('undo',{planId:second}),agent('undo',{planId:second})]);
 assert.ok(simultaneous.some(r=>r.ok));
 for(const r of simultaneous){assert.ok(r.ok||r.status===409);await r.body.cancel();}
 assert.equal((await operator.undo(second)).job.state,'undone');
 await facts(first,2,1);
 await operator.undo(first);
 await facts(baseline,1,0);
 await operator.undo(baseline);
 assert.deepEqual(await heads(),{head_id:null,record_head:null,pending_id:null});
 assert.deepEqual(await native(),{projectIds:[],bytes:0});
} finally {await app.stop();}
