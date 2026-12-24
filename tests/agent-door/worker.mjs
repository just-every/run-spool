import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';
export async function nativeWorker(app,{project,ingestKey,destination}){
 const done=answer=>{assert.ok(!answer.isError,answer?._meta?.['com.runeditrun/error']?.code);return answer.structuredContent;};
 await app.adopt();
 const config={name:'Native standing admission',enabled:false,channel:'mail',destination,kinds:['new_issue'],windowMs:60000,threshold:2};
 const created=await app.json(`/api/projects/${project}/alerting/rules`,'POST',config);
 const current=(await app.json(`/api/projects/${project}/alerting/rules`)).find(row=>row.id===created.id);
 const args={project,id:created.id,...config,enabled:true,revision:current.revision};
 const preview=done(await app.call('spool.alerts.preview',{...args,idempotency_key:randomUUID()}));
 done(await app.call('spool.alerts.update',{...args,previewToken:preview.token,idempotency_key:randomUUID()}));
 const capture=async name=>app.json('/api/ingest/'+project,'POST',{version:1,eventId:randomUUID(),release:'1.0.0',build:'web-1',environment:'production',type:name,message:name,frames:[{file:'https://checkout.example/worker.js',line:1,column:0,function:name}],breadcrumbs:[]},{Authorization:'Bearer '+ingestKey});
 await capture('StandingNativeFirst');
 await app.adopt(autonomousPolicy(),{paused:true});
 const before=(await app.mail()).length;
 await app.schedule(Date.now()+120000);
 assert.equal((await app.mail()).length,before,'Pause stops the real agent-configured worker before mail');
 const jobs=(await app.DB.prepare('SELECT j.id,j.state FROM alert_mail_jobs j JOIN alert_intents i ON i.id=j.id WHERE i.rule_id=?').bind(created.id).all()).results;assert.ok(jobs.length,'Native capture created real durable delivery jobs');
 await app.adopt();await app.schedule(Date.now()+180000);
 const delivered=(await app.mail()).filter(message=>jobs.some(job=>job.id===message.deliveryId));
 assert.equal(delivered.length,1,'A resumed native worker executes through its retained admission');
 assert.ok(delivered.every(message=>message.text.includes('Prepared by Agent door conformance for Dana Engineer.')),'Standing effects retain the originating native actor');
 assert.ok(delivered.every(message=>/^Agent door conformance for Dana Engineer <[^<>]+>$/.test(message.from)),'The queued provider payload names its retained agent and sponsor as sender');
 console.log('PROBE BASE-AGENT-008 acceptance-7: native destination test and resumed standing mail -> provider payload sender names Agent door conformance for Dana Engineer; Pause and detach prevent sends nobody approved');
 // Invalid public intake creates a real capture-loss attention item. Its
 // agent-configured alternate uses the same retained actor at the mail edge.
 done(await app.call('spool.followups.update',{project,destination,channel:'mail',idempotency_key:randomUUID()}));
 const invalid=await app.request('/api/ingest/'+project,'POST',{version:1,eventId:'synthetic-spool-invalid'},{Cookie:'',Authorization:'Bearer '+ingestKey});
 assert.equal(invalid.status,400);await invalid.body?.cancel();
 await app.schedule(Date.now()+210000);
 const attention=(await app.json('/api/projects/'+project+'/follow-up')).rows.find(row=>row.reason==='capture_loss_invalid');
 assert.ok(attention,'Public refusal produces populated native follow-up work');
 assert.ok(attention.notices.some(notice=>notice.state==='completed'),'The configured alternate notice completes');
 const notice=(await app.mail()).find(message=>message.subject==='Spool needs attention'&&message.text.includes(attention.id));
  assert.match(notice?.text??'',/^(An alert|An error alert|Something Spool|Some data).*\n\nSee what is waiting/,'The backup reads what waits and where to look');
 assert.ok(notice,'The follow-up crosses the real provider edge');
 assert.match(notice.from,/^Agent door conformance for Dana Engineer <[^<>]+>$/,'Follow-up sender retains the configuring agent and sponsor');
 done(await app.call('spool.followups.update',{project,destination:null,idempotency_key:randomUUID()}));
 console.log('PROBE BASE-AGENT-008 acceptance-7-followup: authorized invalid intake -> native attention and one completed alternate notice with agent and sponsor sender');
 // Where the company asks first, the yes to a rule is the yes to its messages.
 const asked=async()=>(await app.DB.prepare("SELECT count(*) n FROM agent_door_approvals WHERE json_extract(saved,'$.tool') LIKE 'spool.workers.%'").first()).n;
 const askFirst={schema:'rer-agent-policy/1',catalogue:'rer-agent-classes/1',rules:[{id:'standard',class:'standard',do:'autonomous'},{id:'rest',class:'*',do:'approval',approver:['sponsor'],wait:'PT8H'}],spend:{none:true}};
 const ruleMail=async name=>(await app.mail()).filter(message=>message.subject.startsWith('Spool new issue')&&message.subject.includes(name)).length;
 const saved=async()=>(await app.json(`/api/projects/${project}/alerting/rules`)).find(row=>row.id===created.id);
 const save=async(over)=>{const next={...args,threshold:1,revision:(await saved()).revision,...over},shown=done(await app.call('spool.alerts.preview',{...next,idempotency_key:randomUUID()}));
  const answer=await app.call('spool.alerts.update',{...next,previewToken:shown.token,idempotency_key:randomUUID()}),reference=answer._meta['com.runeditrun/approval']??answer._meta['com.runeditrun/error']?.approval;
  assert.ok(reference?.id,'Saving the rule asks a person');return (await app.json('/agents/api/approvals/'+reference.id)).approval;};
 const approve=async({id,revision,summary_sha256})=>{await app.json(`/agents/api/approvals/${id}/approve`,'POST',{revision,summary_sha256});assert.equal((await app.json('/agents/api/approvals/'+id)).approval.state,'executed');};
 await app.adopt(askFirst);
 const before2=await asked(),approval=await save({});
 assert.ok(approval.summary.recipients.length,'The approval names who hears of the alerts');
 for(const words of [/^Sends when an error is seen for the first time$/,/^By email, to the recipient/,/^At most, for each error: once when it is new/,/sends by itself from then on/])assert.ok(approval.summary.items.some(item=>words.test(item)),`The approval says ${words}`);
 await approve(approval);
 await capture('StandingYesFirst');await app.schedule(Date.now()+240000);
 assert.equal(await ruleMail('StandingYesFirst'),1,'An approved rule sends without another question');
 assert.match(await (await app.request('/agents')).text(),/Dana Engineer said yes on .*Sends by itself, also while agents are paused/);
 // A wider rule asks again, and the approved one keeps sending meanwhile.
 const wider=await save({kinds:['new_issue','regression']});
 await capture('StandingYesSecond');await app.schedule(Date.now()+300000);
 assert.equal(await ruleMail('StandingYesSecond'),1,'The approved version keeps sending while a wider one waits');
 assert.equal(JSON.parse((await saved()).kinds).length,1);
 await app.json(`/agents/api/approvals/${wider.id}/reject`,'POST',{revision:wider.revision,summary_sha256:wider.summary_sha256});
 // The company can still choose to answer for each message.
 await app.json(`/api/projects/${project}/alerting/sending/each`,'POST',{});
 // The question is asked by the next run, not by the request that brought the error. A policy holds for five minutes, so the runs stay within them.
 await capture('StandingYesEach');for(const later of [0,60000,120000])await app.schedule(Date.now()+later);
 assert.equal(await ruleMail('StandingYesEach'),0);assert.equal(await asked(),before2+1,'One question for one message, however often the schedule runs');
 await app.json(`/api/projects/${project}/alerting/sending/by-rule`,'POST',{});
 console.log('PROBE BASE-AGENT-008 standing yes: one approval names recipients, moments and rate -> the rule sends unasked; a wider rule asks again; asking for each message stays possible');
 // What a person approved goes on while agents are paused, and the page says so beside Pause and beside the rule.
 await app.adopt(askFirst,{paused:true});await capture('StandingYesPaused');await app.schedule(Date.now()+540000);
 assert.equal(await ruleMail('StandingYesPaused'),1,'A pause does not silence a rule a person approved');
 const pausedPage=await (await app.request('/agents')).text();assert.match(pausedPage,/data-agents-pause-note/);assert.match(pausedPage,/also while agents are paused/);
 return {async stopped(){
  const alerts=async()=>(await app.mail()).filter(message=>!message.deliveryId.startsWith('follow-up-')),count=(await alerts()).length;
  await capture('StandingNativeStopped');await app.schedule(Date.now()+600000);
  assert.equal((await alerts()).length,count,'Detached Business authority cannot execute queued standing mail');
  const told=(await app.mail()).filter(message=>message.text?.includes('StandingNativeStopped'));
  assert.ok(told.length<=1&&told.every(message=>/access was withdrawn/.test(message.text)),'Only the owner is told, with the reason');
  console.log('Native standing worker: durable real jobs; Pause no-send without a yes; resumed attributed delivery; detached Business no-send.');
 }};
}
