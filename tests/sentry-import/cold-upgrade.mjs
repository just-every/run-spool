// Populate the released .56 schema before installing the verification
// migration. The owner's status read certifies the cold lineage: each refusal
// carries a decreasing details.remaining, which the client follows to the end.
import assert from 'node:assert/strict';
import {upgradeFixture} from './upgrade-accounting-fixture.mjs';
const released=process.argv[2],current='dist/server/wrangler.json';
assert.ok(released);
const migration='0128_import_record_verification.sql';
const f=await upgradeFixture(released,{deferImportMigrations:[migration]}),c=f.client(f.owner);
try {
 let newest;
 for(let i=0;i<60;i++) {
  const p=await c.plan(f.bundle(['p'+String(i).padStart(3,'0')]),{catchup:i>0});
  assert.equal((await c.apply(p.planId,p.fingerprint)).job.state,'completed');newest=p.planId;
 }
 await f.app.applyImportMigration(migration);await f.app.restart(current);
 const state=await f.heads(),native=await f.native(),pending=[];
 const resumed=f.client(async(action,input,headers)=>{
  const res=await f.owner(action,input,headers);
  if(res.status===409) {
   const body=await res.clone().json();
   assert.equal(body.error,'import_lineage_verification_pending');
   pending.push(body.details.remaining);
   assert.deepEqual(await f.heads(),state);assert.deepEqual(await f.native(),native);
  }
  return res;
 });
 const status=await resumed.status(newest);
 assert.equal(status.job.state,'completed');
 assert.ok(pending.length>0,'a cold lineage first answers verification pending');
 assert.ok(pending.every((n,i)=>n>0 && (i===0 || n<pending[i-1])),'each retry keeps the layers it verified');
 const verified=pending.length;
 const report=await resumed.reconcile(newest);
 assert.equal(pending.length,verified,'a certified lineage needs no further verification');
 assert.equal(report.counts.sourceRecords,61);
 assert.deepEqual(report.projectIds,native.projectIds);assert.equal(report.sentry.nativeBytes,native.bytes);
 console.log('60 cold released layers, verification remaining',pending.join(','),'native',native.projectIds.length,native.bytes);
} finally {await f.app.stop();}
