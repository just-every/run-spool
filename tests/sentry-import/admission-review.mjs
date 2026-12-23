import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { admissionRuntime } from '../admission-runtime.mjs';
import { authBindings, signIn, confirmEmailLink } from '../auth.mjs';
import { hashToken } from '../../src/modules/operator-auth/crypto.mjs';
import { followErasure } from '../project-erasure/follow.mjs';
import { importSource } from '../source-import.mjs';
import { sentryDoorClient } from '../../scripts/sentry-import.mjs';
import { rosterClient } from '../../scripts/sentry-roster.mjs';

const organization = 'aster-studio';
const created = '2026-11-30T12:00:00Z';
const email = 'mira@example.org';
const member = {id:'21', email, name:'Mira Example', orgRole:'member', pending:false, expired:false,
  dateCreated:created, user:{id:'31', isActive:true, isSuspended:false, isManaged:false, emails:[{email, is_verified:true}]}};
const secondEmail='rowan@example.org';
const second={...member,id:'22',email:secondEmail,user:{...member.user,id:'32',emails:[{email:secondEmail,is_verified:true}]}};
const people=[member,second];
const team = {id:'41', slug:'studio', name:'Studio', dateCreated:created};
const projects = ['desk', 'portal'].map((slug,i)=>({id:String(i+1), slug, name:slug, dateCreated:created, teams:[team]}));
const collection = (kind,response,scope={})=>({kind,project:null,...scope,pages:[{cursor:null,nextCursor:null,response}]});
const bundle = {format:'spool-sentry-org-export',version:1,organization:{id:'11',slug:organization,region:'us'},
  window:{start:created,end:created},omissions:[],collections:[collection('projects',projects),collection('releases',[]),collection('teams',[team]),
    collection('members',people),collection('team-members',people.map(person=>({...person,teamRole:'member'})),{team:team.slug})]};

for (const flag of ['idp:role-restricted','partnership:restricted']) {
  test('hold Sentry member with '+flag, async()=>{
    const {memberIdentity} = await importSource(new URL('../../src/domain/members/import-model.ts',import.meta.url));
    assert.equal(memberIdentity({...member,flags:{[flag]:true}}).directoryEligible,false);
  });
}

let app, owner, roster, review;
before(async()=>{
  app = await admissionRuntime({}, {hostedMail:true});
  owner = await signIn(app.origin,{emailLink:true});
  const client = sentryDoorClient({endpoint:app.origin,cookie:owner,organization});
  const plan = await client.plan(Buffer.from(JSON.stringify(bundle)));
  assert.equal(plan.counts.rejected,0);
  await client.apply(plan.planId,plan.fingerprint);
  roster = rosterClient(app.origin,owner);
  review = await roster.review(organization);
  assert.equal(review.members[0].projects.length,2);
});
after(async()=>{await app?.close()});

test('the owner must see the exact project scopes before admitting a person',async()=>{
  const edited = structuredClone(review);
  edited.members[0].projects.pop();
  await assert.rejects(roster.apply(edited),/review/i);
  assert.equal(await app.DB.prepare('SELECT COUNT(*) n FROM spool_organizations').first('n'),0);
});

test('a full native mailbox budget leaves a pending admission untouched',async()=>{
  await roster.apply(review);
  const key=await hashToken(authBindings(app.origin).SESSION_SECRET,'rate','magic:email:127.0.0.1:'+email);
  const db=app.DB;
  await db.prepare('INSERT INTO oa_limits(key,window,count) VALUES(?,?,5)').bind(key,Math.floor(Date.now()/900000)).run();
  try {
    assert.equal((await app.call('/auth/magic-link',{email})).status,429);
    const operators=await db.prepare('SELECT COUNT(*) n FROM oa_operators WHERE email=?').bind(email).first('n');
    assert.equal(operators,0,'a refused request cannot create a native operator');
    const row=await db.prepare('SELECT operator_id FROM spool_members WHERE email=?').bind(email).first();
    assert.equal(row.operator_id,null,'a refused request cannot prepare a native identity');
  } finally {await db.prepare('DELETE FROM oa_limits WHERE key=?').bind(key).run()}
});

test('ordinary mailbox proof gives the admitted member exactly both reviewed projects',async()=>{
  await roster.apply(review);
  assert.equal((await app.call('/auth/magic-link',{email})).status,202);
  assert.equal(await app.DB.prepare('SELECT COUNT(*) n FROM spool_project_grants').first('n'),0);
  const cookie=await confirmEmailLink(app.origin,email);
  const response=await app.call('/api/organization/me',undefined,{Cookie:cookie});
  assert.equal(response.status,200);
  const me=await response.json();
  assert.deepEqual(me.projects.map(p=>[p.id,p.role]).sort(),review.members[0].projects.map(p=>[p.project,p.role]).sort());
});

test('directory review continues to show a pending sign-in after an owner edits its role',async()=>{
  assert.equal((await app.call('/auth/magic-link',{email:secondEmail})).status,202);
  const directory=async()=>(await (await app.call('/api/organization',undefined,{Cookie:owner})).json()).members.find(m=>m.email===secondEmail);
  const person=await directory();
  assert.equal(person.operatorStatus,'admitted');
  const response=await app.call('/api/organization/members/'+person.id,{role:'member',grants:[],version:person.version},{Cookie:owner},'PUT');
  assert.equal(response.status,200);
  assert.equal((await directory()).operatorStatus,'admitted');
});

test('a person can still sign in to the surviving project after erasure',async()=>{
  const target=await admissionRuntime({}, {hostedMail:true});
  try {
    const cookie=await signIn(target.origin,{emailLink:true});
    const client=sentryDoorClient({endpoint:target.origin,cookie,organization});
    const plan=await client.plan(Buffer.from(JSON.stringify(bundle)));
    await client.apply(plan.planId,plan.fingerprint);
    const people=rosterClient(target.origin,cookie),review=await people.review(organization);
    await people.apply(review);
    const [erased,survivor]=review.members[0].projects;
    const root='/api/projects/'+erased.project+'/erasure';
    const call=async(path,method,body)=>{
      const response=await target.call(path,body,{Cookie:cookie},method);
      assert.ok(response.ok,'owner erasure returned HTTP '+response.status);
      return response.json();
    };
    const preview=await call(root,'GET');
    assert.equal(preview.deleted.spool_members??0,0);
    await followErasure(call,await call(root,'POST',{confirm:erased.project,planHash:preview.planHash}));
    assert.equal((await target.call('/auth/magic-link',{email})).status,202);
    const session=await confirmEmailLink(target.origin,email);
    const me=await (await target.call('/api/organization/me',undefined,{Cookie:session})).json();
    assert.deepEqual(me.projects.map(p=>p.id),[survivor.project]);
  } finally {await target.close()}
});
