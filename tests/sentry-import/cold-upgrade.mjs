// Populate the released .56 schema before installing the verification
// migration. Every verification retry uses the same authenticated public door.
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
 const report=await resumed.reconcile(newest);
 assert.equal(report.counts.sourceRecords,61);
 assert.deepEqual(pending,Array.from({length:14},(_,i)=>56-4*i));
 assert.deepEqual(report.projectIds,native.projectIds);assert.equal(report.sentry.nativeBytes,native.bytes);
 console.log('60 cold released layers, verification remaining',pending.join(','),'native',native.projectIds.length,native.bytes);
} finally {await f.app.stop();}
