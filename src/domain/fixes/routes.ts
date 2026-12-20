import branding from '../../branding.json' with { type: 'json' };
import { restoredWork, RESTORED_WORK_REASON } from '../restored-work';
import { agentAuthority, type NativeAuthority } from '../agent-door/native-authority';
import { runtimeBindings } from '../../auth/bindings';
import { jsonBody, ownerProjectRouter, ownerWrites } from '../owner-router';
import { reproducerView } from '../reproducers/view';
import { checkConnection, connection, publicConnection } from './connection';
import { grantSpec, proposalInput } from './grant';
import { GrantRefused, RECEIPT_LIMIT, STEP_RECEIPTS } from './provider';
import { delegate, projectDelegations, repositoryProof, withdraw } from './delegation';
import { advance, workflowView } from './workflow';

// Every proposal is inert. The person can approve it once or explicitly
// delegate matching draft steps to its preparing agent. Only Advance can
// consume standing authority, and that never writes a one-off approval.
const routes = ownerProjectRouter();
const s = (db: D1Database, sql: string, ...args: any[]) => db.prepare(sql).bind(...args);
const audit = (db: D1Database, project: string, kind: string, detail: object, time: number) =>
 s(db, 'INSERT INTO audit SELECT ?,?,?,?,? WHERE changes()=1', crypto.randomUUID(), project, kind, JSON.stringify(detail), time);
const current = (c: any) => s(c.env.DB, 'SELECT * FROM fix_workflows WHERE project=? AND id=?', c.req.param('project'), c.req.param('fix')).first<any>();
const view = async (c: any, row: any) => workflowView(c.env.DB, runtimeBindings(c.env), row, c.get('ownerSession'));
const canCheckConnection = (session: NativeAuthority) => session.operator.role === 'owner' && session.kind !== 'agent' && session.kind !== 'reviewer';
// A provider step needs the workflow's lease: taken atomically, only while no
// other step holds it and only when the receipt budget can hold the whole step.
const full = (c:any) => c.json({code:'fix_workflow_budget',error:'This issue has 10 active fix workflows. Review pending drafts and reconcile uncertain steps before proposing another.'},409);
const LEASE_MS = 5 * 60_000;
const expiredLease = (c: any, row: any, time: number) => s(c.env.DB, 'DELETE FROM fix_leases WHERE workflow=? AND until<=?', row.id, time);
// With `afterClaim`, this must directly follow the claim UPDATE: changes()=1 means
// this request's own claim succeeded, so a stale request never takes the lease.
const takeLease = (c: any, row: any, time: number, afterClaim: boolean) => s(c.env.DB,
 `INSERT INTO fix_leases(workflow,project,until) SELECT ?,?,? WHERE ${afterClaim ? 'changes()=1 AND ' : ''}
 EXISTS(SELECT 1 FROM fix_workflows WHERE id=? AND revision=?)
 AND (SELECT COUNT(*) FROM fix_receipts WHERE workflow=?)+?<=? ON CONFLICT(workflow) DO NOTHING`,
 row.id, row.project, time + LEASE_MS, row.id, row.revision + Number(afterClaim), row.id, STEP_RECEIPTS, RECEIPT_LIMIT);
async function refusedLease(c: any, row: any) {
 const used = (await s(c.env.DB, 'SELECT COUNT(*) n FROM fix_receipts WHERE workflow=?', row.id).first<any>()).n;
 const error = used + STEP_RECEIPTS > RECEIPT_LIMIT
  ? `This workflow's receipt budget (${RECEIPT_LIMIT}) cannot hold another step, so nothing was sent to GitHub. Propose a new fix workflow to continue.`
  : 'Another step of this workflow is in progress; nothing was sent to GitHub.';
 return c.json({ error, workflow: await view(c, await current(c)) }, 409);
}
// Runs one leased step and always releases the lease.
async function leasedStep(c:any,row:any,time:number,standing?:{name:string}) {
 const until=time+LEASE_MS;
 let failure:unknown;
 try {
  await advance(c.env.DB,runtimeBindings(c.env),standing?{...row,expires:Math.min(until,time+JSON.parse(row.grant_spec).durationMinutes*60_000)}:row,c.get('ownerSession'),until,standing);
  return null;
 }
 catch (error) { failure=error; }
 finally { await s(c.env.DB, 'DELETE FROM fix_leases WHERE workflow=? AND until=?', row.id,until).run(); }
 const workflow=await view(c,await current(c));
 const uncertain=workflow.activity==='uncertain';
 const error=uncertain ? workflow.nextAction : failure instanceof Error ? failure.message : 'Provider step failed';
 return c.json({error,workflow,...uncertain?{code:'fix_outcome_uncertain'}:{}},failure instanceof GrantRefused?409:502);
}
const revision = (value: unknown) => { if (!Number.isSafeInteger(value) || (value as number) < 1) throw new Error('Workflow revision required'); return value as number; };

routes.get('/', async c => {
 const project = c.req.param('project')!, issue = c.req.query('issue');
 if (!issue || !await s(c.env.DB, 'SELECT 1 FROM issues WHERE project=? AND id=?', project, issue).first()) return c.json({ error: 'Issue not found' }, 404);
 const env=runtimeBindings(c.env), owner=canCheckConnection(c.get('ownerSession'));
 const cursor=c.req.query('cursor'), id=c.req.query('id');
 const before=cursor && /^(\d{1,16})\.([a-f0-9-]{36})$/.exec(cursor);
 if (cursor && (!before || id)) return c.json({error:'Invalid history cursor'},400);
 // All active work stays visible on the first page. Retained history is
 // seek-paged independently so a newly active workflow cannot hide an old one.
 const rows=(await s(env.DB,`SELECT f.*,a.activity FROM fix_workflows f JOIN fix_workflow_activity a ON a.id=f.id
  WHERE f.project=? AND f.issue=? ${id?'AND f.id=?':before?"AND a.activity='history' AND (f.proposed,f.id)<(?,?)":''}
  ORDER BY (a.activity='history'),f.proposed DESC,f.id DESC LIMIT 21`,
  project,issue,...id?[id]:before?[Number(before[1]),before[2]]:[]).all<any>()).results;
 if(id&&!rows.length)return c.json({error:'Workflow not found'},404);
 const active=rows.filter(r=>r.activity!=='history'), history=rows.filter(r=>r.activity==='history');
 const page=history.slice(0,10),last=page.at(-1);
 return c.json({connection:publicConnection(connection(env)),canCheckConnection:owner,
  ...owner&&!cursor?{delegations:await projectDelegations(env,project)}:{},
  ...!id&&!cursor?{capacity:{active:active.length,limit:10}}:{},
  next:history.length>page.length?`${last.proposed}.${last.id}`:null,
  workflows:await Promise.all([...active,...page].map(row=>view(c,row)))});
});

routes.get('/delegations', async c => {
 if (!canCheckConnection(c.get('ownerSession'))) return c.json({error:'Installation owner session required'},403);
 return c.json({delegations:await projectDelegations(runtimeBindings(c.env),c.req.param('project')!)},200,{'Cache-Control':'no-store'});
});

routes.post('/:fix/delegate', async c => {
 if (!canCheckConnection(c.get('ownerSession'))) return c.json({error:'Installation owner session required'},403);
 const row=await current(c);
 if (!row) return c.json({error:'Workflow not found'},404);
 return delegate(c,runtimeBindings(c.env),row,await jsonBody(c.req.raw,1024));
});

routes.post('/delegations/:id/withdraw', async c => {
 if (!canCheckConnection(c.get('ownerSession'))) return c.json({error:'Installation owner session required'},403);
 return withdraw(c,runtimeBindings(c.env));
});

routes.post('/connection-check', async c => {
 if (!canCheckConnection(c.get('ownerSession'))) return c.json({ error: 'Installation owner session required' }, 403);
 const result = await checkConnection(connection(runtimeBindings(c.env)));
 return c.json(result, 200, { 'Cache-Control': 'no-store' });
});

routes.post('/', async c => {
 const project = c.req.param('project')!, b = await jsonBody(c.req.raw, 4096), input = proposalInput(b);
 const row = typeof b.reproducer === 'string' ? await s(c.env.DB, 'SELECT * FROM reproducers WHERE project=? AND id=?', project, b.reproducer).first<any>() : null;
 if (!row) return c.json({ error: 'Reproducer not found' }, 404);
 const reproducer = await reproducerView(c.env.DB, row), run = reproducer.runs.find(item => item.id === b.run);
 if (run?.historical) return c.json({ error: RESTORED_WORK_REASON }, 409);
 if (!run || run.outcome !== 'reproduced') return c.json({ error: `A fix branch needs a run that ${branding.name} confirmed as reproduced` }, 409);
 const id = crypto.randomUUID(), time = Date.now(), grant = await grantSpec(id, input, reproducer, run);
 const actor=agentAuthority(c.req.raw);if(actor)grant.pullRequest.body+=`\n\nPrepared by ${actor.context.actor.label}. This is a data artifact, not a code repair.`;
 try {
  await ownerWrites(c, [
   s(c.env.DB, 'INSERT INTO fix_workflows(id,project,issue,reproducer,run,flow,grant_spec,revision,proposed,updated) VALUES(?,?,?,?,?,?,?,1,?,?)', id, project, row.issue, row.id, run.id, input.flow, JSON.stringify(grant), time, time),
   ...actor?[s(c.env.DB,'INSERT INTO spool_agent_custody VALUES(?,?,?,?,?)','fix',id,project,JSON.stringify((({person,agent,scopes,clientId,consent})=>({person:{id:person.id},agent,scopes,clientId,consent}))(actor.context)),JSON.stringify(actor.context.actor))]:[],
   audit(c.env.DB, project, 'fix_proposed', { workflow: id, issue: row.issue, repository: input.repository }, time),
  ]);
 } catch (error) { if (String((error as Error).message).includes('fix_workflow_budget')) return full(c); throw error; }
 return c.json(await view(c, await s(c.env.DB, 'SELECT * FROM fix_workflows WHERE id=?', id).first()), 201);
});

// Approval (or renewal after expiry) of exactly the recorded grant.
routes.post('/:fix/approve', async c => {
 const session=c.get('ownerSession');
 if(session.kind==='agent'||session.kind==='reviewer')return c.json({code:'native_person_required'},403);
 const b = await jsonBody(c.req.raw, 1024), expected = revision(b.revision), row = await current(c), time = Date.now();
 if (!row) return c.json({ error: 'Workflow not found' }, 404);
 if(await restoredWork(c.env.DB,row.project,'fix',row.id))return c.json({ error: RESTORED_WORK_REASON },409);
 const nativeConsent=await s(c.env.DB,"SELECT 1 FROM spool_native_approvals WHERE kind='fix' AND id=?",row.id).first();
 if (row.approved !== null && time < row.expires && nativeConsent) return c.json({ error: 'The grant is already approved and unexpired' }, 409);
 const minutes = JSON.parse(row.grant_spec).durationMinutes,proofReference=crypto.randomUUID();
 const [updated] = await ownerWrites(c, [
  s(c.env.DB, 'UPDATE fix_workflows SET approved=?,expires=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM fix_leases WHERE workflow=fix_workflows.id)', time, time + minutes * 60_000, time, row.id, expected),
  s(c.env.DB,'INSERT INTO spool_native_approvals(kind,id,project,person,name,revision,created,reference) SELECT ?,?,?,?,?,?,?,? WHERE changes()=1','fix',row.id,row.project,session.operator.id,session.operator.displayName,expected+1,time,proofReference),
  s(c.env.DB,"INSERT INTO fix_receipts(id,workflow,project,step,method,target,outcome,status,detail,at) SELECT ?,?,?,'native_repository_consent','LOCAL',?,'succeeded',NULL,?,? WHERE changes()=1",crypto.randomUUID(),row.id,row.project,JSON.parse(row.grant_spec).repository,JSON.stringify({id:session.operator.id,name:session.operator.displayName,revision:expected+1,created:time}),time),
  audit(c.env.DB, row.project, 'fix_approved', { workflow: row.id, revision: expected + 1 }, time),
 ]);
 if (!updated.meta.changes) return c.json({ error: 'Revision conflict' }, 409);
 const approved = await current(c);
 const agentPrepared=await s(c.env.DB,"SELECT 1 FROM spool_agent_custody WHERE kind='fix' AND id=?",row.id).first();
 if (!agentPrepared && connection(runtimeBindings(c.env)).state === 'configured' && !approved.pull_number) {
  const time = Date.now(), [, leased] = await ownerWrites(c, [expiredLease(c, approved, time), takeLease(c, approved, time, false)]);
  if (!leased.meta.changes) return refusedLease(c, approved);
  const failed = await leasedStep(c, approved,time); if (failed) return failed;
 }
 return c.json(await view(c, await current(c)));
});

routes.post('/:fix/advance', async c => {
 const b = await jsonBody(c.req.raw, 1024), expected = revision(b.revision), row = await current(c);
 if (!row) return c.json({ error: 'Workflow not found' }, 404);
 if(await restoredWork(c.env.DB,row.project,'fix',row.id))return c.json({ error: RESTORED_WORK_REASON },409);
 const session=c.get('ownerSession'), env=runtimeBindings(c.env);
 if(session.kind==='reviewer')return c.json({error:'Native authority required'},403);
 const reference=session.kind==='agent' && session.context.nativeProof?.reference;
 const proof=session.kind==='agent' && reference ? repositoryProof(env,row.project,row.id,session.context,reference) : null;
 const permission=await proof?.read();
 if(session.kind==='agent'&&!permission)return c.json({error:'Current native repository permission required'},409);
 const standing=permission?.kind==='standing'?permission:undefined;
 if(!standing && row.approved===null)return c.json({error:'Approve the grant first'},409);
 if(standing && row.pull_number)return c.json({error:'Draft already recorded. Standing permission ends at the draft.'},409);
 if(expected!==row.revision)return c.json({error:'Revision conflict'},409);
 const time=Date.now();
 try {
  const [,claimed,leased]=await ownerWrites(c,[
   expiredLease(c,row,time),
   s(env.DB,`UPDATE fix_workflows SET revision=revision+1,updated=? WHERE id=? AND revision=?
    AND NOT EXISTS(SELECT 1 FROM fix_leases WHERE workflow=fix_workflows.id)
    AND NOT EXISTS(SELECT 1 FROM fix_workflow_activity WHERE id=fix_workflows.id AND activity IN ('running','uncertain'))`,time,row.id,expected),
   takeLease(c,row,time,true),
   ...standing?[s(env.DB,`INSERT INTO fix_receipts SELECT ?,?,?,'standing_repository_consent','LOCAL',?,'succeeded',NULL,?,? WHERE changes()=1`,
    crypto.randomUUID(),row.id,row.project,JSON.parse(row.grant_spec).repository,
    JSON.stringify({id:standing.person,name:standing.name,created:standing.created,delegation:standing.delegation,revision:expected+1,
     approvers:session.kind==='agent'?session.context.approvers:[]}),time)]:[],
   audit(env.DB,row.project,'fix_advanced',{workflow:row.id,revision:expected+1},time),
   ...proof?[proof.guard()]:[],
  ]);
  if(!claimed.meta.changes){
   const activity=await s(env.DB,'SELECT activity FROM fix_workflow_activity WHERE id=?',row.id).first<any>();
   if(activity?.activity==='uncertain')return c.json({code:'fix_outcome_uncertain',error:'A previous provider step is uncertain. Inspect Needs attention and reconcile it before advancing.',workflow:await view(c,await current(c))},409);
   if(activity?.activity!=='running')return c.json({error:'Revision conflict'},409);
  }
  if(!leased.meta.changes)return refusedLease(c,row);
 } catch(error) {
  if(String(error).includes('fix_workflow_budget'))return full(c);
  throw error;
 }
 const failed=await leasedStep(c,{...row,revision:expected+1},time,standing);
 if(failed)return failed;
 return c.json(await view(c,await current(c)));
});

export default routes;
