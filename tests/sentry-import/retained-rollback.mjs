// Compare two successor builds on copies of one released Worker database.
import assert from 'node:assert/strict';
import {upgradeFixture} from './upgrade-accounting-fixture.mjs';
const [released,prior]=process.argv.slice(2),current='dist/server/wrangler.json';
assert.ok(released && prior);
const f=await upgradeFixture(released),owner=f.client(f.owner);
async function apply(route,data,catchup=true) {
 const client=f.client(route),plan=await client.plan(data,{catchup});
 assert.equal((await client.apply(plan.planId,plan.fingerprint)).job.state,'completed');
 return plan.planId;
}
try {
 await apply(f.owner,f.bundle([]),false);
 await apply(f.owner,f.bundle(['aaaa']));
 await apply(f.owner,f.bundle(['bbbb'],79));
 const previous=await apply(f.grant,f.bundle(['cccc'],79));
 const head=await apply(f.owner,f.bundle(['dddd']));
 for(const [build,expected] of [[prior,81],[current,82]]) {
  await f.app.withRetainedBuild(build,released,async()=>{
   assert.equal((await owner.undo(head)).job.state,'undone');
   assert.deepEqual(await f.heads(),{head_id:previous,record_head:previous,pending_id:null});
   const native=await f.native();
   assert.equal(native.projectIds.length,3);assert.equal(native.bytes,513);
   await f.app.restart(released);
   const {uploadId}=await owner.upload(f.bundle(['roll']));
   const p=await owner.call('plan',{uploadId,catchup:true}),all=[...p.differences.gone];
   let cursor=p.goneCursor;
   while(cursor) {
    const page=await owner.call('plan',{planId:p.planId,goneCursor:cursor});
    all.push(...page.gone);cursor=page.goneCursor;
   }
   console.log('Retained .56 after',build===prior?'prior':'corrected','Undo:',p.summary.gone,'advertised,',new Set(all).size,'distinct, native',native.projectIds.length,native.bytes);
   assert.equal(p.summary.gone,expected);assert.equal(all.length,82);assert.equal(new Set(all).size,82);
  });
 }
} finally {await f.app.stop();}
