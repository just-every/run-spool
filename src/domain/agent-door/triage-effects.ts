import type { Bindings } from '../../auth/bindings';
import { ToolRefusal, type ToolDefinition } from '../../modules/agent-door/index.ts';
import type { EffectPlan } from '../../modules/agent-door/effect-types.ts';
import { servesTriageTool } from './issue-triage';
import { withTriageEffect } from './native-authority';
import { withAgentProjection } from './read-projection';

// Each of these reads its native store. In particular, fixes.read reads
// receipts without calling GitHub, and retention.preview only counts rows.
const nativeReads = new Set([
 'spool.grouping.read', 'spool.reproducers.read', 'spool.repairs.read', 'spool.fixes.read',
 'spool.releases.read', 'spool.deployments.read', 'spool.alerts.read', 'spool.alerts.destinations',
 'spool.followups.read', 'spool.access.read', 'spool.credentials.read',
 'spool.retention.read', 'spool.retention.preview', 'spool.witness.read', 'spool.issues.discussion',
 'spool.projects.origins', 'spool.privacy.propose_rule',
]);

// These internal records include project responsibility and priority. They
// grant no access and schedule no delivery, runner or provider operation.
const nativeRecords = new Set([
 'spool.proposals.create', 'spool.grouping.preview', 'spool.alerts.preview',
 'spool.reproducers.create', 'spool.fixes.create',
 'spool.repairs.record', 'spool.repairs.check', 'spool.repairs.record_fact', 'spool.issues.comment',
 'spool.issues.assign', 'spool.issues.set_priority',
 'spool.projects.dry_run',
]);

// Setting up the company's own projects. Only a key's digest arrives, and a
// website entry lets that address send errors but never read them.
const projectSetup = new Set([
 'spool.projects.create', 'spool.projects.connect', 'spool.projects.verify_intake', 'spool.projects.allow_origin',
]);

export function triageEffects(env: Bindings, tool: ToolDefinition): ToolDefinition {
 const update = tool.name === 'spool.issues.update';
 const internal = tool.readOnly ? servesTriageTool(tool) || nativeReads.has(tool.name)
  : update || nativeRecords.has(tool.name) || projectSetup.has(tool.name);
 if (!internal && !tool.effectPolicy) return tool;
 // Base also resolves targets and reclassifies before choosing a disposition.
 // Keep read-time repairs out of those earlier phases.
 const {target, revision} = tool;
 return {...tool,
  classify:(args,ctx,completed)=>withAgentProjection(ctx,()=>tool.classify(args,ctx,completed)),
  ...(target ? {target:(args,ctx)=>withAgentProjection(ctx,()=>target(args,ctx))} : {}),
  ...(revision ? {revision:(args,ctx)=>withAgentProjection(ctx,()=>revision(args,ctx))} : {}),
  effectPolicy: tool.effectPolicy ?? {
  surfaces: [tool.name],
  async prepare(args) {
   let evidence: Record<string, unknown> = {tool: tool.name};
   if (update) {
    const issue = await env.DB.prepare('SELECT state,revision FROM issues WHERE project=? AND id=?')
     .bind(args.project,args.issue).first<{state:string;revision:number}>();
    if (!issue || issue.revision !== args.revision) throw new ToolRefusal('revision_conflict');
    if (issue.state === 'suppressed' && args.state === 'open') throw new ToolRefusal('reactivation_delivery_unqualified');
    evidence = {project: args.project, issue: args.issue, before: issue.state, revision: issue.revision, after: args.state};
   }
   const effects: EffectPlan['effects'] = [{kind:'internal'}];
   if (tool.name === 'spool.projects.connect') {
    evidence = {tool: tool.name, project: args.projectId};
    // Issues without any key were brought in from another tracker. Connecting
    // the app moves its live errors here, which the company decides separately.
    const movedIn = await env.DB.prepare('SELECT 1 FROM issues WHERE project=? AND NOT EXISTS(SELECT 1 FROM credentials WHERE project=?) LIMIT 1')
     .bind(args.projectId,args.projectId).first();
    if (movedIn) effects.push({kind:'live-destinations',before:['previous-error-tracker'],after:['spool'],incumbent:'previous-error-tracker'});
   }
   return {surface: 'business-tool', surfaceId: tool.name, operation: 'ordinary',
    complete: true, effects, evidence};
  },
  async execute(args,ctx,fence) {
   const value=await withAgentProjection(ctx,()=>withTriageEffect(ctx,fence,()=>tool.run(args,ctx),tool.readOnly),!tool.readOnly);
   if (tool.name === 'spool.access.read') {
    // Local owner screens can recover sign-in links for undelivered invites.
    // Directory evidence may contain invitation status, never a sign-in link.
    const directory=value.result as {invites?:Array<Record<string,unknown>>};
    if (Array.isArray(directory.invites)) return {...value,result:{...directory,invites:directory.invites.map(invite=>({...invite,localLink:null}))}};
   }
   return value;
  },
 }};
}
