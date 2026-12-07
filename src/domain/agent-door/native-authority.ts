import { AuthError, type Operator } from '../../modules/operator-auth/index.mjs';
import { ToolRefusal, type ToolContext } from '../../modules/agent-door/index.ts';
import type { EffectFence } from '../../modules/agent-door/effect-types.ts';
import { ownerSession, ownerWrite } from '../../auth/session.server';
import type { Bindings } from '../../auth/bindings';
import type { Membership, TeamSession } from '../members/model';
import { resolveMembership } from '../members/resolver';
import { triageRequestFence } from './issue-triage';
import { agentReadPath } from '../agent-access';
import { mintedByCurrentPerson } from '../credential-fence';
import { agentActors as actors, localCredentialId } from './context';
export { agentAuthority, localCredentialId } from './context';

/** A native actor, deliberately without a browser session id or cookie. Only
 * the server's registry bridge can attach it to an exact Request object. */
export interface AgentAuthority {
 kind: 'agent'; operator: Operator; membership?: Membership; context: ToolContext;
 installer?: NonNullable<ReturnType<typeof triageRequestFence>>;
 policy: {envelope:string|null;local_revision:number};
 operation: { id: string; tool: string; project: string | null; target: string };
}
export type NativeAuthority = TeamSession | AgentAuthority | ReviewerAuthority;
const triageFences = new WeakMap<ToolContext, EffectFence>();

export function hasNativeEffect(session: NativeAuthority, tool: string): boolean {
 return session.kind === 'agent' && session.operation.tool === tool && triageFences.get(session.context)?.plan.surfaceId === tool;
}

/** Base supplies a fresh server-owned context for each native execution. */
export async function withTriageEffect<T>(ctx: ToolContext, fence: EffectFence, run: () => Promise<T>, readOnly = false): Promise<T> {
 if (triageFences.has(ctx)) throw new ToolRefusal('operation_mismatch');
 triageFences.set(ctx, fence);
 try {
  const value = await run();
  if (readOnly && !await ctx.db.prepare(`SELECT 1 WHERE (${fence.sql})`).bind(...fence.values).first()) throw new ToolRefusal('approval_evidence_changed');
  return value;
 } finally { triageFences.delete(ctx); }
}

type InstallerFence = AgentAuthority['installer'] | null;
const operatorById = (db: D1Database, id: string, fence?: InstallerFence) =>
 db.prepare(`SELECT id,email,display_name AS displayName,role,status,version,created_at AS createdAt FROM oa_operators WHERE id=?
 ${fence ? `AND ${fence.sql}` : ''}`).bind(id,...fence?.values??[]);

async function admittedOperator<T>(request: Request, db: D1Database, operator: D1PreparedStatement, clientId?: string): Promise<T | null> {
 const id = localCredentialId(clientId);
 if (!id) return operator.first<T>();
 const [operators,grants] = await db.batch([
  operator,
  db.prepare(`SELECT project FROM credentials WHERE hash=? AND kind='agent' AND revoked IS NULL AND ${mintedByCurrentPerson}`).bind(id),
 ]);
 const grant = grants.results[0] as {project:string} | undefined;
 return grant && agentReadPath(request,grant.project) ? (operators.results[0] as T | undefined) ?? null : null;
}

/** A policy classification or replay checks current native access without
 * creating a write authority or loading the policy snapshot used by its fence. */
export async function admitsAgentRequest(request: Request, env: Bindings, ctx: ToolContext) {
 const installer=triageRequestFence(env,request,ctx);
 const operator = await admittedOperator<Operator>(request,env.DB,operatorById(env.DB,ctx.person.id,installer),ctx.clientId);
 if (operator?.status !== 'active') return false;
 return operator.role === 'owner' || !!await resolveMembership(request,env,{operator});
}

export async function withAgentAuthority<T>(request: Request, env: Bindings, ctx: ToolContext,
 operation: AgentAuthority['operation'], run: (results:D1Result[]) => Promise<T>, auditLabels: D1PreparedStatement[] = []): Promise<T> {
 const installer=triageRequestFence(env,request,ctx);
 if(installer && installer.project!==operation.project)throw new ToolRefusal('not_found');
 const [operators,policies,...results] = await env.DB.batch([
  operatorById(env.DB,ctx.person.id,installer),
  env.DB.prepare('SELECT envelope,local_revision FROM agent_door_state WHERE id=1'),
  ...auditLabels,
 ]);
 const operator = operators.results[0] as Operator|undefined;
 if (!operator || operator.status !== 'active') {
  if(installer)throw new ToolRefusal('not_found');
  throw new Error('native_sponsor_unavailable');
 }
 const policy = policies.results[0] as AgentAuthority['policy']|undefined;
 // Read-only classification also runs before the first policy is adopted.
 // The write guard still requires an actual current policy row.
 actors.set(request, {kind:'agent',operator,context:ctx,operation,...installer?{installer}:{},policy:policy??{envelope:null,local_revision:0}});
 try { return await run(results); } finally { actors.delete(request); }
}

export async function requestAuthority(request: Request, env: Bindings, resolver = resolveMembership, nativeProject?: string): Promise<NativeAuthority | null> {
 const actor = actors.get(request)??reviewers.get(request);
 if (!actor) return ownerSession(request,env,resolver);
 // Re-read on every native admission; a saved role is never authority.
 const installer=actor.kind==='agent'?actor.installer:undefined;
 if(installer && nativeProject!==undefined && installer.project!==nativeProject)return null;
 const operator=env.DB.prepare(`SELECT status,version${nativeProject===undefined?'':',EXISTS(SELECT 1 FROM projects WHERE id=?) projectExists'}
  FROM oa_operators WHERE id=? ${installer?`AND ${installer.sql}`:''}`)
  .bind(...nativeProject===undefined?[]:[nativeProject],actor.operator.id,...installer?.values??[]);
 const current = await admittedOperator<{status:string;version:number;projectExists?:number}>(request,env.DB,operator,actor.kind==='agent'?actor.context.clientId:undefined);
 if (current?.status !== 'active' || current.version !== actor.operator.version) return null;
 if(actor.operator.role!=='owner')return resolver(request,env,actor);
 if(current.projectExists===0)throw new AuthError('Project not found',404);
 return actor;
}
export const nativeWrite = (request: Request, env: Bindings) => actors.has(request) || reviewers.has(request) || ownerWrite(request,env);

/** The same transaction fence as a person action, using the native sponsor
 * and current grants instead of manufacturing an oa_sessions row. */
export function agentGuard(db: D1Database, actor: AgentAuthority) {
 const m=actor.membership;
 const decision=actor.context.decidedPolicy;
 const fence=triageFences.get(actor.context);
 return db.prepare(`INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(
 SELECT 1 FROM oa_operators o WHERE o.id=? AND o.status='active' AND o.version=? AND o.role=?
 ${m ? `AND EXISTS(SELECT 1 FROM spool_members m WHERE m.id=? AND m.operator_id=o.id AND m.version=? AND m.role=? AND m.organization=? AND m.state='active'
 ${m.project ? `AND EXISTS(SELECT 1 FROM spool_project_teams t WHERE t.project=? AND t.organization=m.organization)
 ${m.role==='admin'?'':`AND EXISTS(SELECT 1 FROM spool_project_grants g WHERE g.member=m.id AND g.project=? AND g.role=?)`}`:''})` : "AND o.role='owner'"}
 ${localCredentialId(actor.context.clientId) ? `AND EXISTS(SELECT 1 FROM credentials WHERE hash=? AND project=? AND kind='agent' AND revoked IS NULL AND ${mintedByCurrentPerson})`:''}
 ${actor.installer ? `AND ${actor.installer.sql}` : ''}
 ${fence ? `AND (${fence.sql})` : ''}
 AND EXISTS(SELECT 1 FROM agent_door_state policy WHERE policy.id=1 AND policy.local_paused=0 AND policy.envelope IS ? AND policy.local_revision=?
 ${decision ? `AND ${decision.source==='business'?"json_extract(policy.envelope,'$.revision')":'policy.local_revision'}=?` : ''}
 AND (policy.envelope IS NULL OR (json_extract(policy.envelope,'$.paused')=0 AND json_extract(policy.envelope,'$.exp')*1000>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 AND NOT EXISTS(SELECT 1 FROM json_each(policy.envelope,'$.revoked.agents') WHERE value=?)
 AND NOT EXISTS(SELECT 1 FROM json_each(policy.envelope,'$.revoked.consents') WHERE value=?))))
 AND (? IS NULL OR NOT EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=1))
 AND NOT EXISTS(SELECT 1 FROM agent_door_agents a WHERE a.id=? AND a.revoked=1)
 ) THEN 1 ELSE 0 END`).bind(actor.operator.id,actor.operator.version,actor.operator.role,
 ...m?[m.id,m.version,m.role,m.organization,...m.project?[m.project,...m.role==='admin'?[]:[m.project,m.projectRole]]:[]]:[],
 ...localCredentialId(actor.context.clientId)?[localCredentialId(actor.context.clientId),actor.operation.project]:[],
 ...actor.installer?.values??[],
 ...fence?.values??[],
 actor.policy.envelope,actor.policy.local_revision,...decision?[decision.revision]:[],actor.context.agent.id,actor.context.consent??'',actor.context.consent??null,actor.context.agent.id);
}

export function nativeAttribution(db: D1Database, actor: AgentAuthority) {
 const {operation,context}=actor;
 return db.prepare(`INSERT INTO spool_agent_operations(id,project,target,tool,actor,approvers,created)
 SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM audit_context WHERE committed=1)
 ON CONFLICT(id) DO NOTHING`).bind(operation.id,operation.project,operation.target,operation.tool,
 JSON.stringify(context.actor),JSON.stringify(context.approvers),context.now());
}

/** Review Undo is a verified person's act, with no agent identity or borrowed
 * session. The shared review door supplies this server-only context. */
export interface ReviewerAuthority {kind:'reviewer';operator:Operator;membership?:Membership}
const reviewers=new WeakMap<Request,ReviewerAuthority>();
export const reviewerAuthority=(request:Request)=>reviewers.get(request);
export async function withReviewerAuthority<T>(request:Request,env:Bindings,personId:string,run:(results:D1Result[])=>Promise<T>,auditLabels:D1PreparedStatement[]):Promise<T>{
 const [operators,...results]=await env.DB.batch([operatorById(env.DB,personId),...auditLabels]);
 const operator=operators.results[0] as Operator|undefined;
 if(!operator||operator.status!=='active')throw new Error('native_reviewer_unavailable');
 reviewers.set(request,{kind:'reviewer',operator});try{return await run(results);}finally{reviewers.delete(request);}
}
export function reviewerGuard(db:D1Database,actor:ReviewerAuthority){
 const m=actor.membership;
 return db.prepare(`INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=? AND o.status='active' AND o.version=? AND o.role=?
 ${m?`AND EXISTS(SELECT 1 FROM spool_members m WHERE m.id=? AND m.operator_id=o.id AND m.version=? AND m.role=? AND m.organization=? AND m.state='active'
 ${m.project?`AND EXISTS(SELECT 1 FROM spool_project_teams t WHERE t.project=? AND t.organization=m.organization) ${m.role==='admin'?'':`AND EXISTS(SELECT 1 FROM spool_project_grants g WHERE g.member=m.id AND g.project=? AND g.role=?)`}`:''})`:"AND o.role='owner'"}) THEN 1 ELSE 0 END`)
 .bind(actor.operator.id,actor.operator.version,actor.operator.role,...m?[m.id,m.version,m.role,m.organization,...m.project?[m.project,...m.role==='admin'?[]:[m.project,m.projectRole]]:[]]:[]);
}
