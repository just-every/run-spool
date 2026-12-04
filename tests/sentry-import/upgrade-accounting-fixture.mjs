import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';
import { signJws } from '../../src/modules/agent-door/conformance/crypto.mjs';
import { agentRuntime } from '../agent-door/runtime.mjs';

export async function upgradeFixture(initialBuild,options={}) {
 const app=await agentRuntime({},undefined,{initialBuild,mailProvider:'none',...options});
 try {
  await app.adopt();
  const organization='mixed-upgrade', namespace='sentry-org:'+organization;
  const business='/api/imports/business', ownerPath='/api/operator/import/', grantPath='/api/rer/import/';
  const approvedAt=new Date().toISOString();
  const owner=(action,body,headers)=>app.request(ownerPath+action,'POST',body,{'X-Import-Source':namespace,...headers});
  const bearer=(action,body,token,headers)=>app.request(grantPath+action,'POST',body,
   {Cookie:'',Authorization:'Bearer '+token,'X-Import-Source':namespace,...headers});
  const agent=async(action,body,headers)=>bearer(action,body,await app.token({scope:'spool:import'}),headers);
  const grant=async(action,body,headers)=>{
   const {privateKey,kid,issuer,installationId}=app.context.signer,iat=Math.floor(Date.now()/1000);
   const token=await signJws(privateKey,kid,'rer-import-grant+jwt',{v:1,iss:issuer,aud:app.canonicalOrigin,installationId,
    email:app.context.person.email,jti:randomUUID(),iat,exp:iat+300,action,namespace,maxBytes:2097152,maxChunks:32,maxRecords:1000,
    ...action==='apply'?{fingerprint:body.reviewedFingerprint,approvedAt,approvalRecordId:'synthetic-review'}:{}});
   return bearer(action,body,token,headers);
  };
  const historyUndo=(_,body)=>app.request(business+'/'+body.planId+'/undo','POST',{});
  const client=route=>sentryDoorClient({organization,transport:(action,body,_,headers)=>route(action,body,headers)});
  const fixture=JSON.parse(await readFile(new URL('../fixtures/sentry/organization.json',import.meta.url)));
  const collection=(kind,response)=>({kind,project:null,pages:[{cursor:null,nextCursor:null,response}]});
  function bundle(slugs,notes=0,offset=0) {
   const projects=slugs.map(slug=>({id:slug,slug,name:'Test é',dateCreated:'2026-01-01T00:00:00Z'}));
   return Buffer.from(JSON.stringify({...fixture,organization:{...fixture.organization,slug:organization},
    collections:[collection('projects',projects),collection('releases',[]),...notes?[collection('annotations',
     Array.from({length:notes},(_,i)=>({id:'note-'+(i+offset),text:'Local annotation. '.repeat(29)})))]:[]]}));
  }
  const heads=()=>app.DB.prepare('SELECT head_id,record_head,pending_id FROM ik_door_namespaces WHERE namespace=?').bind(namespace).first();
  async function native() {
   const {results}=await app.DB.prepare(`SELECT p.id,p.name,p.created,m.source FROM projects p
    LEFT JOIN sentry_import_targets m ON m.kind='project' AND m.id=p.id ORDER BY p.id`).all();
   assert.ok(results.every(row=>row.source!==null),'each native project retains its source metadata');
   return {projectIds:results.map(p=>p.id),bytes:results.reduce((sum,{source,...native})=>
    sum+Buffer.byteLength(JSON.stringify({native,source:JSON.parse(source)})),0)};
  }
  async function facts(planId,records,projects) {
   const n=await native(), rows=(await app.json(business)).history;
   assert.equal(n.projectIds.length,projects);assert.equal(n.bytes,171*projects);
   const report=await client(owner).reconcile(planId);
   for(const value of [rows.find(r=>r.planId===planId),await client(owner).status(planId),report]) {
    assert.deepEqual(value.projectIds,n.projectIds);assert.equal(value.sentry.nativeBytes,n.bytes);
   }
   assert.equal(report.ok,true);assert.equal(report.counts.sourceRecords,records);
   assert.equal(report.counts.nativeTargets,n.projectIds.length);
   assert.equal(new Set(report.sourceIds.map(r=>JSON.stringify([r.kind,r.sourceId]))).size,records);
   console.log(`Native D1: ${n.projectIds.length} projects, ${n.bytes} UTF-8 bytes, ${records} source records`);
  }
  return {app,owner,agent,grant,historyUndo,business,client,bundle,heads,native,facts};
 } catch(error){await app.stop();throw error;}
}

export async function refusal(response,expected) {
 const body=await response.json();
 assert.equal(response.status,409,JSON.stringify({expected,actual:body.error}));
 assert.equal(body.error,expected);
}
