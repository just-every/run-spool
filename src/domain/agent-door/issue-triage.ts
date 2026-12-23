import type { Bindings } from '../../auth/bindings';
import { ToolRefusal, type ToolContext } from '../../modules/agent-door/index.ts';
import { agentReadPath } from '../agent-access';
import { withUndelivered } from '../alerts/undelivered';
import { installerGrantId, installerPredicate } from './installer/authority';
import { liveInstallerCredential } from './installer/listing';

// These routes have fixed read classes or derive their write class from
// the selected issue. Policy admission needs no queue or packet contents.
export const queueRoute = (route:string,method:string) => [
 'issues','issue','issue-search','issue-export','packet','occurrences','occurrence',
 'assignment-members','issue-assignment','issue-priority','issue-comment','issue-discussion',
].includes(route) || (method==='GET' && ['occurrence-export','outcomes','releases','release-health','affected-users','feedback-reports'].includes(route));

const triageTools = new Set([
 'spool.projects.list', 'spool.issues.list', 'spool.issues.read', 'spool.packets.read', 'spool.outcomes.read',
 'spool.issues.search', 'spool.issues.export', 'spool.occurrences.list', 'spool.occurrences.read', 'spool.feedback.read', 'spool.health.read',
 'spool.issues.assignees', 'spool.issues.assign', 'spool.issues.set_priority',
 'spool.affected.read', 'spool.notifications.read', 'spool.issues.update', 'spool.proposals.create',
 'spool.proposals.list', 'spool.proposals.read', 'spool.credentials.list',
]);
export const servesTriageTool = (tool: {name: string}) => triageTools.has(tool.name);

/** Only the registry's synthetic native requests reach this fence. The raw
 * bearer and existing project-key transports keep their own admission rules. */
export function triageRequestFence(env: Bindings, request: Request, ctx: ToolContext) {
 if (!installerGrantId(ctx.clientId)) return null;
 const path = new URL(request.url).pathname;
 const match = /^\/api\/projects\/([^/]+)\/(.+)$/.exec(path);
 if (!match || ctx.consent) throw new ToolRefusal('not_found');
 const project = decodeURIComponent(match[1]);
 if (project !== env.SPOOL_INSTALLER_PROJECT_ID) throw new ToolRefusal('not_found');
 const read = request.method === 'GET' && (agentReadPath(request, project) || match[2] === 'assignment-members' || /^grouping-proposals\/[^/]+$/.test(match[2]));
 const propose = request.method === 'POST' && match[2] === 'grouping-proposals';
 const update = request.method === 'PATCH' && /^issues\/[^/]+(?:\/assignment)?$/.test(match[2])
  || request.method === 'PUT' && /^issues\/[^/]+\/priority$/.test(match[2]);
 const scope = read ? 'spool:evidence' : propose ? 'spool:propose' : update ? 'spool:issues' : null;
 if (!scope || !ctx.scopes.includes(scope)) throw new ToolRefusal('not_found');
 return {project, ...installerPredicate(env, ctx.clientId, ctx.person.id, project, ctx.agent.id)};
}

/** Project and credential discovery are projections of the caller's grant.
 * Neither read passes through the sponsor's installation-wide listing. */
export async function triageListing(env: Bindings, route: 'projects'|'credentials', project: unknown, ctx: ToolContext) {
 if (ctx.consent || !ctx.scopes.includes('spool:evidence')) throw new ToolRefusal('insufficient_scope');
 const credential = await liveInstallerCredential(env, ctx.clientId, ctx.person.id, route === 'credentials' ? String(project) : undefined, ctx.agent.id);
 if (!credential) throw new ToolRefusal('not_found');
 if (route === 'credentials') return [credential];
 const row = await env.DB.prepare('SELECT id,name FROM projects WHERE id=?').bind(credential.projectId).first();
 if (!row) throw new ToolRefusal('not_found');
 return withUndelivered(env.DB, [row]);
}
