import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
import {agentRuntime} from './runtime.mjs';

const day=86400000;

export async function agingIssue(){
 const app=await agentRuntime();
 try{await agingJourney(app);}finally{await app.stop();}
}

/** One issue whose messages differ and whose old events expire while people work on it. */
async function agingJourney(app){
 const project='synthetic-spool-aging',base='/api/projects/'+project;
 const created=await app.json('/api/projects','POST',{id:project,name:'Aging issue'});
 await app.json(base+'/releases','POST',{name:'1.0.0',build:'aging-1'});
 const capture=(id,message)=>app.json('/api/ingest/'+project,'POST',{version:1,eventId:id,release:'1.0.0',build:'aging-1',environment:'production',type:'PaymentError',message,frames:[{file:'https://checkout.example/app.js',line:7,column:0,function:'pay'}],breadcrumbs:[]},{Cookie:'',Authorization:'Bearer '+created.ingestKey});
 const issueOf=async id=>(await app.json(base+'/issues')).find(row=>row.id===id);
 const {issue}=await capture('aging-old','Card declined');
 assert.equal((await issueOf(issue)).title,'PaymentError: Card declined');
 for(const [id,message] of [['aging-middle','Bank did not answer'],['aging-new','Ledger is offline']])assert.equal((await capture(id,message)).issue,issue,'The message is no part of the identity');
 assert.equal((await issueOf(issue)).title,'PaymentError: Ledger is offline','An issue is read under its newest message');

 const packet=await app.json(`${base}/issues/${issue}/packet`);
 assert.equal(packet.issue.title,'PaymentError: Ledger is offline');

 // An agent asks to ignore the issue, and nobody answers before the night.
 await app.adopt(heldPolicy());
 const waiting=await issueOf(issue),asked=await app.call('spool.issues.update',{project,issue,state:'suppressed',revision:waiting.revision,idempotency_key:randomUUID()});
 const reference=asked._meta['com.runeditrun/error']?.approval??asked._meta['com.runeditrun/approval'];assert.ok(reference?.id,'The change waits for a person');

 // The oldest event reaches the end of its window.
 await app.DB.prepare("UPDATE events SET received=received-? WHERE project=? AND id='aging-old'").bind(91*day,project).run();
 const expire=async kept=>{for(let run=0;run<20&&(await issueOf(issue)).count>kept;run++)await app.schedule(Date.now());assert.equal((await issueOf(issue)).count,kept,'The nightly clean-up removed the old event');};
 await expire(2);
 assert.equal((await issueOf(issue)).title,'PaymentError: Ledger is offline','The clean-up keeps the newest message');
 console.log('PROBE aging issue: three messages of one error -> one issue under its newest message, also after its oldest event expired');

 const {approval}=await app.json('/agents/api/approvals/'+reference.id);
 const answered=(await app.json(`/agents/api/approvals/${approval.id}/approve`,'POST',{revision:approval.revision,summary_sha256:approval.summary_sha256})).approval;
 assert.equal(answered.state,'executed',`A yes given after the nightly clean-up still counts: ${answered.code}`);
 const ignored=await issueOf(issue);assert.equal(ignored.state,'suppressed');assert.equal(ignored.revision,waiting.revision+1,'Only the person\'s decision is a new revision');
 console.log('PROBE aging issue: approval asked for before the clean-up and given after it -> executed once');
}
