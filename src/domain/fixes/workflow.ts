import branding from '../../branding.json' with { type: 'json' };
import { restoredWork, RESTORED_WORK_REASON } from '../restored-work';
import { authorityGuard } from '../owner-authority';
import { delegationOffer, repositoryProof } from './delegation';
import type { NativeAuthority } from '../agent-door/native-authority';
import { hash, scrub } from '../privacy';
import type { Deployment } from '../exposure/evidence';
import { exposureProof } from '../exposure/proof';
import { reproducerView } from '../reproducers/view';
import { connection, publicConnection } from './connection';
import { reproducerFile } from './grant';
import { GrantRefused, ProviderSession } from './provider';
import { protectFixSession } from '../follow-up/fix-boundary';

const s = (db: D1Database, sql: string, ...args: any[]) => db.prepare(sql).bind(...args);
// Provider answers and native consent history retain only their declared fields.
const commit = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null;
const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const receipts = async (db: D1Database, workflow: string) => (await s(db, 'SELECT * FROM fix_receipts WHERE workflow=? ORDER BY at,id', workflow).all<any>()).results.map(row => ({ ...row, detail: JSON.parse(row.detail) }));
const succeeded = (rows: any[], step: string) => rows.filter(row => row.step === step && row.outcome === 'succeeded');

async function inputs(db: D1Database, row: any) {
 const reproducer = await reproducerView(db, await s(db, 'SELECT * FROM reproducers WHERE id=?', row.reproducer).first());
 return { reproducer, run: reproducer.runs.find(run => run.id === row.run) };
}

// Deployed is independent of merged: a deployment manifest registered for this
// repository must name the merge commit, or a compare receipt must show the
// deployed commit contains it.
async function deployment(db: D1Database, row: any, grant: any, rows: any[]): Promise<(Deployment & { commit: string; source: string }) | null> {
 if (!row.merge_sha) return null;
 const manifests = (await s(db, 'SELECT m.release,m.environment,m.commit_sha,m.deployed_at,r.seq FROM deployment_manifests m JOIN releases r ON r.project=m.project AND r.name=m.release WHERE m.project=? AND lower(m.repository)=? ORDER BY m.deployed_at,m.release', row.project, `https://github.com/${grant.repository}`.toLowerCase()).all<any>()).results;
 const contains = (commit: string) => succeeded(rows, 'compare_commits').some(r => r.target.endsWith(`/compare/${row.merge_sha}...${commit}`) && ['ahead', 'identical'].includes(r.detail.status));
 const found = manifests.find(m => m.commit_sha === row.merge_sha || contains(m.commit_sha));
 return found ? { release: found.release, sequence: found.seq, environment: found.environment, at: found.deployed_at, commit: found.commit_sha, source: found.commit_sha === row.merge_sha ? 'deployment_manifest' : 'deployment_manifest_and_compare_receipt' } : null;
}

export async function workflowView(db: D1Database, env: any, row: any, viewer:NativeAuthority, now = Date.now()) {
 const prepared=await s(db,"SELECT actor,principal FROM spool_agent_custody WHERE kind='fix' AND id=?",row.id).first<any>();
 const activeApprovals=(await s(db,"SELECT person AS id,name,revision,created,reference FROM spool_native_approvals WHERE kind='fix' AND id=? ORDER BY revision DESC LIMIT 1",row.id).all()).results;
 const grant = JSON.parse(row.grant_spec), rows = await receipts(db, row.id), link = connection(env);
 const historical = await restoredWork(db,row.project,'fix',row.id);
 const approvedBy=activeApprovals.length?activeApprovals.map(({reference,...person}:any)=>person):rows.filter(r=>r.step==='native_repository_consent'&&r.outcome==='succeeded').sort((a,b)=>a.detail.revision-b.detail.revision).slice(-1).map(r=>r.detail);
 const deployed = await deployment(db, row, grant, rows), checks = succeeded(rows, 'read_checks').at(-1);
 const branch = succeeded(rows, 'create_branch')[0], pull = succeeded(rows, 'open_draft_pull_request')[0], merge = succeeded(rows, 'read_pull_request').find(r => r.detail.merged);
 const activity=row.activity??(await s(db,'SELECT activity FROM fix_workflow_activity WHERE id=?',row.id).first<any>())?.activity;
 const attention=activity==='uncertain'&&viewer.kind!=='agent'&&viewer.kind!=='reviewer'
  ?await s(db,`SELECT id, revision, (SELECT json_group_array(step) FROM follow_up_fix_steps WHERE workflow=? AND state='uncertain') steps
   FROM follow_up_attention WHERE project=? AND source='fix' AND source_id=? AND state='uncertain' AND historical=0`,row.id,row.project,row.id).first<any>():null;
 const blocked=activity==='running'||activity==='uncertain';
 const standingUse=succeeded(rows,'standing_repository_consent').at(-1)?.detail;
 const person=viewer.kind!=='agent'&&viewer.kind!=='reviewer';
 const offer=person&&viewer.operator.role==='owner'&&prepared&&!historical&&!blocked?await delegationOffer(env,row):null;
 const principal=prepared&&JSON.parse(prepared.principal);
 const actor=viewer.kind==='agent'?viewer.context.scopes.includes('spool:fixes')?viewer.context:null:person?principal:null;
 const proof=actor&&prepared&&!historical&&!blocked?await repositoryProof(env,row.project,row.id,actor).read():null;
 const usable=proof?.kind==='standing'&&row.pull_number?null:proof;
 const expired = row.approved !== null && now >= row.expires;
 // Until merged, an expired grant is what blocks the next step, so it leads.
 const status = blocked ? activity
  : deployed ? 'deployed'
  : row.merged ? 'merged'
  : expired ? 'grant_expired'
  : row.pull_number ? 'pull_request_open'
  : row.approved === null ? (usable?.kind==='standing' ? 'delegated' : 'proposed')
  : link.state === 'configured' ? 'approved' : 'approved_awaiting_connection';
 return {
  id: row.id, preparedBy:prepared?JSON.parse(prepared.actor):null,approvedBy,activity,...attention?{attention:{...attention,steps:JSON.parse(attention.steps)}}:{},delegationOffer:offer,standingUse:standingUse??null,
  proofReference:person?activeApprovals[0]?.reference??null:usable?.reference??null,
  permission:usable?{kind:usable.kind,authorizedBy:usable.name,created:usable.created}:null,
  nextAction:historical?'Restored history only.':activity==='uncertain'?'Inspect the provider and reconcile in Needs attention. Do not retry.':
   activity==='running'?'A provider step is in progress. Read again before acting.':
   row.pull_number&&!row.approved?'Draft recorded. A separate exact grant is required for provider reads.':
   usable&&person?'The preparing agent can request this step under company policy.':
   usable?'Call spool.fixes.advance with the proof reference under company policy.':
   row.merged?'Merge observed.':link.state!=='configured'?'Configure the GitHub App connection.':'Check the native grant and current agent authority.',
  issue: row.issue, reproducer: row.reproducer, run: row.run, flow: row.flow, revision: row.revision, grant, status: historical ? 'historical' : status, ...(historical?{historical:true}:{}),
  connection: publicConnection(link),
  states: {
   proposed: { at: row.proposed },
   approved: row.approved === null ? null : { at: row.approved, expires: row.expires, expired },
   branch: branch ? { at: branch.at, name: grant.branch, receipt: branch.id } : null,
   pullRequest: row.pull_number ? { number: row.pull_number, url: row.pull_url, at: pull?.at ?? null, head: row.head_sha, receipt: pull?.id ?? null } : null,
   merged: row.merged ? { at: row.merged, commit: row.merge_sha, source: 'provider_receipt', receipt: merge?.id ?? null } : null,
   deployed: deployed ? { release: deployed.release, sequence: deployed.sequence, environment: deployed.environment, at: deployed.at, commit: deployed.commit, source: deployed.source } : null,
  },
  ci: checks ? { at: checks.at, head: checks.target.split('/commits/')[1]?.split('/')[0] ?? null, ...checks.detail } : null,
  receipts: rows.map(r => ({ id: r.id, step: r.step, method: r.method, target: r.target, outcome: r.outcome, status: r.status, detail: r.detail, at: r.at })),
  exposure: deployed ? await exposureProof(db, row.project, row.issue, row.flow, deployed, row.proposed, now) : null,
 };
}

// Callers hold the workflow's step lease (routes.ts), which reserved this
// step's receipts. One step forward under the approved grant: open the branch and draft pull
// request, or read its state, checks and whether a deployment contains it.
// The token is minted for this call only and revoked before returning.
export async function advance(db: D1Database, env: any, row: any, authority:NativeAuthority, until:number, standing?:{name:string}) {
 if(await restoredWork(db,row.project,'fix',row.id))throw new GrantRefused(RESTORED_WORK_REASON);
 const link = connection(env);
 if (link.state !== 'configured') throw new GrantRefused(`Approved, awaiting connection: configure GITHUB_CONNECTION to let ${branding.name} act on this grant.`);
 const grant = JSON.parse(row.grant_spec), repo = `/repos/${grant.repository}`, session = new ProviderSession(db, row, grant, link);
 const actor=authority.kind==='agent'?authority:undefined;
 await protectFixSession(db,row,session,until,()=>[
  authorityGuard(db,authority),
  ...actor?[repositoryProof(env,row.project,row.id,actor.context,actor.context.nativeProof!.reference).guard()]:[],
 ]);
 // A provider receipt may have committed immediately before interruption of
 // the workflow cache update. Read that evidence before opening another PR.
 if(!row.pull_number){
  const previous=succeeded(await receipts(db,row.id),'open_draft_pull_request').at(-1);
  if(previous&&Number.isSafeInteger(previous.detail.number)&&previous.detail.number>0){
   row={...row,pull_number:previous.detail.number,pull_url:previous.detail.url,head_sha:commit(previous.detail.head)};
   await s(db,'UPDATE fix_workflows SET pull_number=?,pull_url=?,head_sha=? WHERE id=? AND pull_number IS NULL',row.pull_number,row.pull_url,row.head_sha,row.id).run();
  }
 }
 // A recovered success is final for the draft-only permission.
 if (standing && row.pull_number) return;
 if (!row.expires || Date.now() >= row.expires) await session.refuse('advance', 'The approved grant has expired; approve a renewed grant to continue.');
 const done = (step: string) => receipts(db, row.id).then(rows => succeeded(rows, step).length > 0);
 const update = (sql: string, ...args: any[]) => s(db, `UPDATE fix_workflows SET ${sql},updated=? WHERE id=?`, ...args, Date.now(), row.id).run();
 try {
  await session.open();
  if (!row.pull_number) {
   if (!await done('create_branch')) {
    const base = await session.call('read_base', 'GET', `${repo}/git/ref/heads/${grant.base.split('/').map(encodeURIComponent).join('/')}`);
    await session.call('create_branch', 'POST', `${repo}/git/refs`, { ref: `refs/heads/${grant.branch}`, sha: base.summary.sha });
   }
   if (!await done('commit_file')) {
    const { reproducer, run } = await inputs(db, row), content = reproducerFile(reproducer, run);
    if (await hash(content) !== grant.file.sha256) await session.refuse('commit_file', 'The reproducer record differs from the approved file.');
    await session.call('commit_file', 'PUT', `${repo}/contents/${grant.file.path.split('/').map(encodeURIComponent).join('/')}`, { message: `Add ${branding.name} reproducer ${row.reproducer}`, content: base64(content), branch: grant.branch });
   }
   const nativeApprover=standing??await s(db,"SELECT name FROM spool_native_approvals WHERE kind='fix' AND id=? ORDER BY revision DESC LIMIT 1",row.id).first<{name:string}>();
   const body=grant.pullRequest.body+(nativeApprover?`\n\nNative repository grant authorized by ${nativeApprover.name}.${standing?' Standing permission for draft data only.':''}`:'')+(actor?.context.approvers.length?`\nCompany approval: ${actor.context.approvers.map(p=>p.name).join(', ')}.`:'');
   const pull = await session.call('open_draft_pull_request', 'POST', `${repo}/pulls`, { title: grant.pullRequest.title, body, head: grant.branch, base: grant.base, draft: true });
   if (!Number.isSafeInteger(pull.summary.number) || pull.summary.number < 1 || !/^https:\/\/[^\s?#]+$/.test(pull.summary.url)) throw new Error('GitHub returned an unexpected pull request');
   await update('pull_number=?,pull_url=?,head_sha=?', pull.summary.number, scrub(pull.summary.url), commit(pull.summary.head));
   return;
  }
  const pull = await session.call('read_pull_request', 'GET', `${repo}/pulls/${row.pull_number}`), merged = pull.summary.merged ? commit(pull.summary.mergeCommit) : null, head = commit(pull.summary.head);
  if (merged) await update('head_sha=?,merged=COALESCE(merged,?),merge_sha=COALESCE(merge_sha,?)', head ?? row.head_sha, Date.parse(pull.summary.mergedAt) || Date.now(), merged);
  else await update('head_sha=?', head ?? row.head_sha);
  if (head) await session.call('read_checks', 'GET', `${repo}/commits/${head}/check-runs`);
  const merge = merged ?? row.merge_sha;
  if (merge) {
   const compared = new Set(succeeded(await receipts(db, row.id), 'compare_commits').map(r => r.target));
   const later = (await s(db, 'SELECT DISTINCT commit_sha FROM deployment_manifests WHERE project=? AND lower(repository)=? AND commit_sha<>? ORDER BY deployed_at DESC LIMIT 3', row.project, `https://github.com/${grant.repository}`.toLowerCase(), merge).all<any>()).results;
   for (const { commit_sha } of later) if (!compared.has(`${repo}/compare/${merge}...${commit_sha}`)) await session.call('compare_commits', 'GET', `${repo}/compare/${merge}...${commit_sha}`);
  }
 } finally { await session.close(); }
}
