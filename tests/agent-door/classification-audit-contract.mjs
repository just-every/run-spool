import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {autonomousPolicy,heldPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs';

/** Policy and revision refusals preserve native triage records and execution usage. */
export async function classificationAuditContract(app,{project,issue}){
 const tool='spool.issues.update';
 const projectPath=`/api/projects/${project}`,issuePath=`${projectPath}/issues/${issue}`;
 const issues=()=>app.json(`${projectPath}/issues`);
 const readIssue=async()=>(await issues()).find(row=>row.id===issue);
 const expectedClasses=[{class:'live',facts:{measure:1,service:project}}];
 const auditRows=async()=>{
  const rows=[];let after='0';
  for(;;){
   const page=await app.json('/agents/api/audit?after='+after);
   assert.equal(page.differs_from_policy,0,'Retained audit decisions reconcile with their signed policy');
   rows.push(...page.rows);
   if(!page.rows.length)return rows;
   assert.notEqual(page.cursor,after,'Audit pagination advances');after=page.cursor;
  }
 };
 const effects=async()=>{
  const result={issueList:await issues()};
  for(const table of ['events','event_grouping','issues','issue_resolutions','issue_recurrence_boundaries','alerts','alert_intents','alert_mail_jobs','alert_history','alert_reactivation_markers','outcomes','audit','spool_agent_operations','spool_agent_custody']){
   result[table]=(await app.DB.prepare(`SELECT * FROM ${table} WHERE project=? ORDER BY rowid`).bind(project).all()).results;
  }
  result.attempts=(await app.DB.prepare('SELECT a.* FROM alert_mail_attempts a JOIN alert_mail_jobs j ON j.id=a.delivery_id WHERE j.project=? ORDER BY a.rowid').bind(project).all()).results;
  result.usage=(await app.DB.prepare('SELECT * FROM agent_door_usage ORDER BY rowid').all()).results;
  result.issueChanges=(await app.DB.prepare('SELECT * FROM agent_door_events WHERE uri=? ORDER BY sequence').bind(`spool://projects/${project}/issues/${issue}`).all()).results;
  result.mail=await app.mail();return result;
 };
 const snapshot=async()=>{
  const result=await effects();
  for(const table of ['agent_door_calls','agent_door_approvals','agent_door_reviews','agent_door_events']){
   result[table]=(await app.DB.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results;
  }
  return result;
 };
 const fixture=await readIssue();
 assert.ok(fixture&&fixture.count>0,'Prepare an existing captured issue through its native owner door');
 await app.json(issuePath,'PATCH',{state:'open',revision:fixture.revision});
 for(const [baseline,makePolicy] of [['autonomous',autonomousPolicy],['held',heldPolicy]]){
  const policy=makePolicy(),rule='synthetic-spool-live-'+baseline;
  policy.rules.push({id:rule,class:'live',do:'blocked'});
  const revision=app.context.revision+1;
  await app.adopt(policy,{revision});
  const current=await readIssue();
  assert.ok(current&&current.count>0,'Suppression refusal targets a populated native issue');
  assert.equal(current.state,'open','The fixture has not already suppressed the issue');
  const args={project,issue,state:'suppressed',revision:current.revision,idempotency_key:randomUUID()};
  const before=await snapshot(),priorAudit=await auditRows();
  assert.ok(before.events.some(row=>row.issue===issue),'Occurrence membership is nonempty before refusal');
  assert.ok(before.alert_mail_jobs.length>0,'Delivery preservation is checked against real native jobs');
  assert.ok(before.usage.length>0,'Refusal cannot erase or add to existing execution usage');
  const answer=await app.call(tool,args);
  assert.equal(answer.isError,true);
  assert.deepEqual(answer._meta['com.runeditrun/error'],{code:'policy_blocked',class:'live',rule,revision,setup_url:app.policyUrl},'The explicit live rule wins over either baseline');
  const decision=await app.decided(answer);
  assert.ok(decision?.id,'The refusal returns its own decision identity');
  assert.deepEqual({disposition:decision.disposition,revision:decision.revision,classes:decision.classes},{
   disposition:'blocked',revision,classes:[{...expectedClasses[0],rule,do:'blocked'}],
  },'The returned classification equals independent native fixture expectations');
  const afterAudit=await auditRows(),matches=afterAudit.filter(row=>row.id===decision.id);
  assert.equal(matches.length,1,'Find exactly the returned decision, never an arbitrary refusal row');
  const [row]=matches;
  assert.deepEqual(row.classes,expectedClasses,'Refused audit retains live, one affected item and the native project');
  assert.deepEqual(row.rules,[{class:'live',rule,do:'blocked'}],'Refused audit retains the independently expected live rule');
  assert.equal(row.revision,revision,'Refused audit retains the adopted fixture revision');
  assert.equal(row.decision,'blocked');assert.equal(row.outcome,'refused');assert.equal(row.code,'policy_blocked');
  assert.equal(row.tool,tool);assert.equal(row.door,'mcp');assert.equal(row.idempotency_key,args.idempotency_key);
  assert.equal(row.agent.id,app.context.agentId);assert.equal(row.consent,app.context.consent);
  assert.equal(row.approval,null,'Blocked suppression opens no approval');assert.equal(row.review,null,'Blocked suppression opens no review');
  assert.deepEqual(afterAudit.filter(item=>item.id!==decision.id),priorAudit,'Only the required refusal audit is added');
  assert.deepEqual(await snapshot(),before,'Refusal preserves occurrence membership, full issues and revisions, deliveries, native work and usage');
  console.log(`PROBE BASE-AGENT-006 acceptance-6-${baseline}: MCP suppression at current native revision with explicit live block -> policy_blocked; exact decision audit has live, measure 1, native project, rule ${rule}, revision ${revision} and refused outcome; captured state, delivery jobs and usage unchanged`);
 }
 await app.adopt();
 const input=(state,revision)=>({project,issue,state,revision,idempotency_key:randomUUID()});
 const open=await readIssue();
 const grant=await app.json(`${projectPath}/keys`,'POST',{kind:'agent'});
 const beforeGrant=await snapshot();
 const projectWrite=await app.request('/mcp','POST',{jsonrpc:'2.0',id:randomUUID(),method:'tools/call',params:{name:tool,arguments:input('suppressed',open.revision)}},{
  Cookie:'',Authorization:`Bearer ${grant.key}`,'MCP-Protocol-Version':'2025-11-25',
 });
 assert.equal(projectWrite.status,403);
 assert.equal((await projectWrite.json()).error?.data?.code,'insufficient_scope');
 assert.deepEqual(await snapshot(),beforeGrant,'An exact-project evidence grant cannot execute triage');

 await app.json(issuePath,'PATCH',{state:'suppressed',revision:open.revision});
 const suppressed=await readIssue();
 assert.equal(suppressed.state,'suppressed');
 assert.equal(suppressed.revision,open.revision+1);
 const beforeMismatch=await snapshot();
 for(const args of [input('open',open.revision),input('open',suppressed.revision+1),
  {...input('open',suppressed.revision+1),expected_revision:suppressed.revision}]){
  const answer=await app.call(tool,args);
  assert.equal(answer.isError,true);
  const conflict=answer._meta['com.runeditrun/error'];
  assert.equal(conflict.code,'revision_conflict');
  assert.equal(conflict.current_revision,suppressed.revision);
  assert.deepEqual(await snapshot(),beforeMismatch,'A mismatched Business revision preserves the issue, alerts, execution usage and receipts');
 }

 await app.adopt(heldPolicy());
 const reopen=await app.call(tool,input('open',suppressed.revision));
 assert.equal(reopen._meta['com.runeditrun/error']?.code,'approval_required');
 const pending=reopen._meta['com.runeditrun/error'].approval;
 const path=`/agents/api/approvals/${pending.id}`;
 const {approval}=await app.json(path);
 assert.deepEqual(approval.classes,expectedClasses,'Reopening a suppressed issue requires live approval');
 await app.json(issuePath,'PATCH',{state:'acknowledged',revision:suppressed.revision});
 const acknowledged=await readIssue();
 assert.equal(acknowledged.state,'acknowledged');
 assert.equal(acknowledged.revision,suppressed.revision+1);
 const beforeApproval=await effects();
 const refused=await app.json(`${path}/approve`,'POST',{revision:approval.revision,summary_sha256:approval.summary_sha256});
 assert.equal(refused.approval.state,'refused');
 assert.equal(refused.approval.code,'revision_conflict','An intervening human triage fences the earlier approval even when classification changes');
 assert.deepEqual(await effects(),beforeApproval,'The approval decision leaves native triage, alerts, execution usage and issue change events intact');

 const currentInput=input('open',acknowledged.revision);
 const current=await app.call(tool,currentInput);
 assert.equal(current.isError,false,current._meta?.['com.runeditrun/error']?.code);
 const decision=current._meta['com.runeditrun/decision'];
 assert.deepEqual(decision.classes.map(({class:kind})=>kind),['standard'],'Fresh triage classifies the current acknowledged issue');
 assert.equal(decision.disposition,'review');
 const review=current._meta['com.runeditrun/review'];assert.ok(review?.id);
 const reopened=await readIssue();
 assert.equal(reopened.state,'open');
 assert.equal(reopened.revision,acknowledged.revision+1);
 const afterWrite=await snapshot();
 const replay=await app.call(tool,currentInput);
 assert.equal(replay.isError,false,replay._meta?.['com.runeditrun/error']?.code);
 assert.deepEqual(replay.structuredContent,current.structuredContent);
 assert.equal(replay._meta['com.runeditrun/review']?.id,review.id);
 assert.deepEqual(await snapshot(),afterWrite,'A completed triage replay applies no additional effect');
 console.log('Issue revision checks passed for older, ahead and mismatched revisions, stale approval after human triage, fresh write and completed replay.');
 await app.adopt();
}
