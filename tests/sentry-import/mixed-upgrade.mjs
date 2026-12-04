// Run from the checkout with both emitted Workers built:
// node tests/sentry-import/mixed-upgrade.mjs /path/to/v0.7.56/dist/server/wrangler.json
import assert from 'node:assert/strict';
import { randomUUID, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { signJws } from '../../src/modules/agent-door/conformance/crypto.mjs';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';
import { startTestWorker } from '../worker.mjs';
import { signIn, testOwner } from '../auth.mjs';

const initialBuild=process.argv[2];
assert.ok(initialBuild,'Supply the emitted v0.7.56 Worker config');
const port=15569, origin=`http://127.0.0.1:${port}`, organization='mixed-upgrade', namespace='sentry-org:'+organization;
const issuer='https://business.example', installationId='fixture-upgrade', kid='synthetic';
const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
const worker=await startTestWorker(port,{
 RER_OWNER_CLAIM_PUBLIC_KEYS:JSON.stringify({[kid]:await webcrypto.subtle.exportKey('jwk',keys.publicKey)}),
 RER_OWNER_CLAIM_ISSUER:issuer,RER_OWNER_CLAIM_INSTALLATION_ID:installationId,RER_OWNER_CLAIM_APP_ORIGIN:origin,
},{initialBuild});
try {
 const cookie=await signIn(origin);
 const request=(path,body,headers={})=>fetch(origin+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,
  Connection:'close','Content-Type':'application/json','X-Import-Source':namespace,...headers},body:JSON.stringify(body)});
 const business='/api/imports/business';
 assert.equal((await request(business,{enabled:true})).status,200);
 const owner=sentryDoorClient({endpoint:origin,organization,cookie});
 const approvedAt=new Date().toISOString();
 const signed=sentryDoorClient({organization,transport:async(action,body,namespace,headers)=>{
  const iat=Math.floor(Date.now()/1000);
  const token=await signJws(keys.privateKey,kid,'rer-import-grant+jwt',{v:1,iss:issuer,aud:origin,installationId,
   email:testOwner,jti:randomUUID(),iat,exp:iat+300,action,namespace,maxBytes:2097152,maxChunks:32,maxRecords:1000,
   ...action==='apply'?{fingerprint:body.reviewedFingerprint,approvedAt,approvalRecordId:'upgrade-review'}:{}});
  return request('/api/rer/import/'+action,body,{...headers,Cookie:'',Authorization:'Bearer '+token});
 }});
 const fixture=JSON.parse(await readFile(new URL('../fixtures/sentry/organization.json',import.meta.url)));
 const collection=(kind,response)=>({kind,project:null,pages:[{cursor:null,nextCursor:null,response}]});
 function bundle(slug,withNotes=false) {
  const project={id:slug,slug,name:'Project '+slug+' é',dateCreated:'2026-01-01T00:00:00Z'};
  return Buffer.from(JSON.stringify({...fixture,organization:{...fixture.organization,slug:organization},
   collections:[collection('projects',[project]),collection('releases',[]),
    ...withNotes?[collection('annotations',Array.from({length:81},(_,i)=>({id:'note-'+i})))]:[]]}));
 }
 const plans=[];
 for (const [slug,client] of [['alpha',owner],['bravo',owner],['charlie',signed]]) {
  const plan=await client.plan(bundle(slug,plans.length===1),{catchup:!!plans.length});
  assert.equal((await client.apply(plan.planId,plan.fingerprint)).job.state,'completed');
  plans.push(plan.planId);
 }
 await worker.restart();
 const db=await worker.db();
 const heads=()=>db.prepare('SELECT head_id,record_head FROM ik_door_namespaces WHERE namespace=?').bind(namespace).first();
 const [first,second,last]=plans;
 assert.deepEqual(await heads(),{head_id:last,record_head:second},'old signed writer left the preceding indexed head');
 async function check(id,count) {
  const {results}=await db.prepare(`SELECT p.id,p.name,p.created,m.source FROM projects p
   JOIN sentry_import_targets m ON m.kind='project' AND m.id=p.id ORDER BY p.id`).all();
  const projectIds=results.map(row=>row.id);
  assert.equal(projectIds.length,count);
  const bytes=results.reduce((sum,{source,...native})=>sum+Buffer.byteLength(JSON.stringify({native,source:JSON.parse(source)})),0);
  const history=await (await request(business)).json(), row=history.history.find(r=>r.planId===id);
  const report=await owner.reconcile(id);
  for (const facts of [row,await owner.status(id),report]) {
   assert.deepEqual(facts.projectIds,projectIds);
   assert.equal(facts.sentry.nativeBytes,bytes);
  }
  assert.equal(report.ok,true);
  assert.equal(report.counts.nativeTargets,count);
  assert.equal(report.counts.sourceRecords,1+count+(count>=2?81:0));
  assert.equal(row.undo.available,true);
  for (const older of plans.slice(0,plans.indexOf(id))) {
   assert.equal(history.history.find(r=>r.planId===older).undo.available,false);
   assert.equal((await owner.status(older)).undo.available,false);
  }
  console.log(`Mixed upgrade: ${count} native project${count===1?'':'s'}, ${bytes} native bytes, ${report.counts.sourceRecords} source records.`);
 }
 await check(last,3);
 async function refused(response,code) {
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,code);
 }
 const report=await owner.call('reconcile',{planId:last});
 assert.ok(report.cursor);
 const tail=await owner.call('reconcile',{planId:last,cursor:report.cursor});
 assert.ok(report.sentry.nativeBytes>0 && tail.nativeBytes>0,'native bytes occur on both report pages');
 assert.ok(report.projectIds.length && tail.projectIds.length,'both pages represent native projects');
 assert.equal(tail.cursor,undefined);
 await refused(await request('/api/operator/import/reconcile',{planId:last,cursor:report.cursor}),'import_report_client_upgrade_required');
 // Fault injection only after ordinary imports. Remove an older version of the
 // shared manifest: distinct-key counts alone cannot see this loss.
 const before=await heads();
 const saved=await db.prepare("SELECT * FROM ik_door_records WHERE plan_id=? AND json_extract(body,'$.kind')='manifest'").bind(first).first();
 await db.prepare("DELETE FROM ik_door_records WHERE plan_id=? AND json_extract(body,'$.kind')='manifest'").bind(first).run();
 for (const action of ['status','reconcile','undo']) {
  await refused(await request('/api/operator/import/'+action,{planId:last},{'X-Import-Report-Pages':'1'}),'import_lineage_incomplete');
 }
 await refused(await request(business),'import_lineage_incomplete');
 assert.deepEqual(await heads(),before);
 assert.equal((await db.prepare('SELECT state FROM ik_jobs WHERE operation_key=?').bind('door:'+last).first()).state,'completed');
 const columns=Object.keys(saved);
 await db.prepare(`INSERT INTO ik_door_records(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).bind(...Object.values(saved)).run();
 await owner.undo(last);
 assert.deepEqual(await heads(),{head_id:second,record_head:second});
 await check(second,2);
 const fourth=await owner.upload(bundle('delta'));
 const preview=await owner.call('plan',{uploadId:fourth.uploadId,catchup:true});
 assert.ok(preview.goneCursor);
 await refused(await request('/api/operator/import/plan',{planId:preview.planId,goneCursor:preview.goneCursor}),'import_report_client_upgrade_required');
 assert.ok((await owner.call('plan',{planId:preview.planId,goneCursor:preview.goneCursor})).gone.length);
 await owner.undo(preview.planId);
 await owner.undo(second);
 assert.deepEqual(await heads(),{head_id:first,record_head:first});
 await check(first,1);
 await owner.undo(first);
 assert.deepEqual(await heads(),{head_id:null,record_head:null});
 assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM projects').first()).total,0);
} finally {await worker.stop();}
