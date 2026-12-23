import assert from 'node:assert/strict';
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

 // The oldest event reaches the end of its window.
 await app.DB.prepare("UPDATE events SET received=received-? WHERE project=? AND id='aging-old'").bind(91*day,project).run();
 const expire=async kept=>{for(let run=0;run<20&&(await issueOf(issue)).count>kept;run++)await app.schedule(Date.now());assert.equal((await issueOf(issue)).count,kept,'The nightly clean-up removed the old event');};
 await expire(2);
 assert.equal((await issueOf(issue)).title,'PaymentError: Ledger is offline','The clean-up keeps the newest message');
 console.log('PROBE aging issue: three messages of one error -> one issue under its newest message, also after its oldest event expired');
}
