import { authenticate } from '../../modules/agent-door/credentials.ts';
import { admit } from '../../modules/agent-door/admission.ts';
import { audit, newAudit, recordDecision, usage, usageToday } from '../../modules/agent-door/audit.ts';
import { acquireDecision, releaseDecision, removeUsage, startExecution } from '../../modules/agent-door/counting.ts';
import { revoked } from '../../modules/agent-door/execution.ts';
import { policyRefusal, policyState } from '../../modules/agent-door/policy-store.ts';
import { decide } from '../../modules/agent-door/policy/decide.ts';
import { openReview } from '../../modules/agent-door/reviews.ts';
import type { ClassAndFacts, Runtime } from '../../modules/agent-door/types.ts';
import type { DoorAction } from '../../modules/import-kit/src/door/protocol.ts';
import { DoorError } from '../../modules/import-kit/src/door/protocol.ts';
import { canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
import type { D1Sql } from '../../modules/import-kit/src/d1/types.ts';
import type { ManagedBindings } from '../../editor/bindings';
import { agentTrust, spoolAgentOptions } from '../agent-door/index.server';
import { auditActor } from '../audit/identity';
import { attributeAuditScope } from '../audit/context';
import { openDoorAtBusinessApproval } from './door.server';

export const importScope = 'spool:import';

function moveClasses(action: DoorAction): ClassAndFacts[] {
 if (action === 'apply') return [{ class:'access', facts:{ measure:1, direction:'widens' } }];
 if (action === 'undo') return [{ class:'destructive', facts:{ measure:1 } }];
 return [{ class:'standard', facts:{ measure:1 } }];
}

/** The Business bearer uses Spool's existing app audience and sponsored-agent
 * policy. The import scope is checked here and never granted to project keys. */
export async function runDelegatedImport(request: Request, env: ManagedBindings, action: DoorAction, key: string, kid: string,
 work: (owner: {id:string;email:string}, authority: D1Sql, approval: string) => Promise<Response>): Promise<Response> {
 const trust = agentTrust(env);
 if (!trust || new URL(request.url).origin !== trust.appOrigin) throw new DoorError('grant_binding_mismatch');
 const options = spoolAgentOptions(env);
 const rt: Runtime = { options, tools: options.tools, now:Date.now };
 const initial = await policyState(rt);
 const principal = await authenticate({ ...rt.options, localCredentials:undefined },request,initial.business);
 if (principal?.source !== 'business' || !principal.consent || revoked(initial,principal)) throw new DoorError('grant_required',401);
 if (principal.person.role !== 'owner' || !principal.scopes.includes(importScope)) throw new DoorError('insufficient_scope');
 // Existing pairings predate this import scope. Their established approval
 // can initialize the switch without a new policy delivery or owner visit.
 await openDoorAtBusinessApproval(env,key);
 const permission=await env.DB.prepare(`SELECT coalesce((SELECT enabled FROM ik_door_settings WHERE installation_id=?),0) AS enabled,
  EXISTS(SELECT 1 FROM ik_door_revoked_keys WHERE installation_id=? AND kid=?) AS revoked`)
  .bind(key,key,kid).first<{enabled:number;revoked:number}>();
 if (permission?.enabled!==1||permission.revoked) throw new DoorError('grant_revoked_or_expired');
 const capacity = await admit(rt,principal);
 if (capacity === 'revoked') throw new DoorError('grant_revoked_or_expired');
 if (typeof capacity === 'number') throw new DoorError('rate_limited',429);

 const db = env.DB, owner = principal.person, classes = moveClasses(action);
 const row = newAudit(rt,principal,'spool.import.'+action,'embedded',null);
 if (!await acquireDecision(rt,row.id)) throw new DoorError('decision_busy',409);
 let evidence: Parameters<typeof audit>[2], authority: D1Sql;
 try {
  const state = await policyState(rt);
  const policy = await db.prepare('SELECT envelope FROM agent_door_state WHERE id=1').first<string>('envelope');
  if (!policy || state.business !== initial.business || JSON.parse(policy).seq !== state.seq || revoked(state,principal)) {
   throw new DoorError('grant_revoked_or_expired');
  }
  const refusal = policyRefusal(rt,state,classes.map(item=>item.class));
  if (refusal) throw new DoorError(refusal.code);
  const totals = await usage(rt,state.document!,principal);
  const decision = decide({document:state.document,revision:state.revision,call:{seed:'spool',agent:principal.agent.id,
   specialist:principal.agent.specialist??null,classes},usageToday:usageToday(totals)});
  if (decision.result !== 'autonomous' && decision.result !== 'review') {
   throw new DoorError(decision.result==='approval'?'approval_required':decision.result==='unset'?'policy_unset':'policy_blocked');
  }
  evidence={document:state.document!,usage:totals,classes,result:decision.result,rules:decision.classes};
  row.decision_id=row.id;
  recordDecision(row,{id:row.id,disposition:decision.result,revision:state.revision,
   classes:decision.classes.map(item=>({...item,facts:classes.find(cls=>cls.class===item.class)!.facts}))});
  const sponsor = await authenticate({...rt.options,localCredentials:undefined},request,state.business);
  const ownerRow = await db.prepare(`SELECT o.version,b.owner_id FROM oa_operators o JOIN bs_settings b ON b.singleton=1
   WHERE o.id=? AND o.email=? AND o.role='owner' AND o.status='active' AND b.stopped=0`)
   .bind(owner.id,owner.email).first<{version:number;owner_id:string}>();
  if (!ownerRow || sponsor?.person.id!==owner.id) throw new DoorError('grant_revoked_or_expired');
  if (!await startExecution(rt,row,principal,classes,state,evidence)) throw new DoorError('grant_revoked_or_expired');
  authority={sql:`EXISTS(SELECT 1 FROM oa_operators o
   JOIN oa_bootstrap claimed ON claimed.singleton=1 AND claimed.claim_id=o.id
   JOIN bs_settings business ON business.singleton=1 AND business.stopped=0 AND business.owner_id=?
   JOIN agent_door_agents agent ON agent.id=? AND agent.sponsor=o.id AND agent.revoked=0
   JOIN agent_door_state policy ON policy.id=1 AND policy.local_paused=0 AND policy.envelope=? AND json_extract(policy.envelope,'$.exp')>unixepoch()
   WHERE o.id=? AND o.email=? AND o.role='owner' AND o.status='active' AND o.version=?)
   AND (EXISTS(SELECT 1 FROM ik_door_settings WHERE installation_id=? AND enabled=1)
    AND NOT EXISTS(SELECT 1 FROM ik_door_revoked_keys WHERE installation_id=? AND kid=?))`,
   params:[ownerRow.owner_id,principal.agent.id,policy,owner.id,owner.email,ownerRow.version,key,key,kid]};
 } finally {
  await releaseDecision(rt,row.id);
 }
 const actor = await auditActor(db,{kind:'agent',authority:principal.agent.id,owner:owner.id});
 attributeAuditScope(actor);
 try {
  const response = await work(owner,authority,canonicalJson([initial.business,owner.id,principal.agent.id]));
  if (response.ok && evidence?.result==='review') {
   row.review={...await openReview(rt,row.tool,principal,row.id,evidence,undefined,'embedded'),by:null};
  }
  row.outcome=response.ok?'done':'refused';
  if (!response.ok) await removeUsage(rt,row.id);
  return response;
 } catch (error) {
  row.outcome='failed';
  throw error;
 } finally {
  await audit(rt,row,evidence);
 }
}
