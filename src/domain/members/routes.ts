import { newOrganization } from './create-organization';
import { connectProject, projectAnswers } from '../first-project.server';
import { importedMembers } from './imports';
import { mailSuppressed, teamMail } from '../../auth/mail.server.mjs';
import { localDevelopmentEnabled } from '../../auth/local.server.mjs';
import { localInvitationLink } from './local-invitations';
import { mintedByCurrentPerson } from '../credential-fence';
import { Hono } from 'hono';
import { requestAuthority as ownerSession, nativeWrite as ownerWrite, type NativeAuthority } from '../agent-door/native-authority';
import { operatorAuth } from '../../auth/session.server';
import { AuthError } from '../../modules/operator-auth/index.mjs';
import { ownerBatch, authorityGuard } from '../owner-authority';
import { auditCommit } from '../audit/context';
import { jsonBody } from '../owner-router';
import { identity } from '../privacy';
import { memberProjects, resolveMembership } from './resolver';
import { fields, name, version, check } from './input';
import { invite, updateMember } from './mutations';
import { serviceRoutes } from './services';
import { s } from './model';

export const memberRoutes=new Hono<any>();
memberRoutes.use('*',async(c,next)=>{
 const session=await ownerSession(c.req.raw,c.env,resolveMembership);
 if(!session)return c.json({error:'Sign in required'},401);
 if(!['GET','HEAD'].includes(c.req.method)&&!ownerWrite(c.req.raw,c.env))return c.json({error:'Same-origin required'},403);
 c.set('teamSession',session);c.header('Cache-Control','no-store');await next();
});
type Organization = { id: string; name: string; created: number };
const organizationStatement=(db:D1Database)=>s(db,'SELECT * FROM spool_organizations ORDER BY created LIMIT 1');
const organization=(db:D1Database)=>organizationStatement(db).first<Organization>();
memberRoutes.get('/me',async c=>{
 const session: NativeAuthority = c.get('teamSession');
 const db: D1Database = c.env.DB;
 let memberId = session.membership?.id;
 let org: Organization | null;
 if (memberId == null) {
  const [organizations, members] = await db.batch<Organization | { id: string }>([
   organizationStatement(db),
   s(db,'SELECT id FROM spool_members WHERE operator_id=?',session.operator.id),
  ]);
  org = (organizations.results[0] as Organization | undefined) ?? null;
  memberId = members.results[0]?.id;
 } else {
  org = await organization(db);
 }
 return c.json({
  profile: { name: session.operator.displayName, email: session.operator.email },
  mailSuppressed: mailSuppressed(c.env),
  teamMail: teamMail(c.env),
  localTransferConfirmation: localDevelopmentEnabled(c.env) && session.kind === 'dev',
  role: session.operator.role === 'owner' ? 'owner' : session.membership!.role,
  memberId,
  organization: org,
  projects: await memberProjects(db,session),
 });
});
memberRoutes.get('/usage',async c=>{
 const session=c.get('teamSession');
 if(session.operator.role!=='owner'&&!['admin','billing'].includes(session.membership?.role))return c.json({error:'Project not found'},404);
 return c.json({usage:(await s(c.env.DB,'SELECT project,reason,SUM(count) count FROM outcomes GROUP BY project,reason').all()).results,budgets:[],invoices:[],availability:{budgets:'not configured',invoices:'not configured'}});
});
memberRoutes.use('*',async(c,next)=>{
 const session=c.get('teamSession');
 if(session.operator.role!=='owner'&&session.membership?.role!=='admin')return c.json({error:'Project not found'},404);
 await next();
});
memberRoutes.route('/imports',importedMembers);
memberRoutes.get('/',async c=>{
 const db=c.env.DB;
 const [org,members,grants,teams,services,scopes,invites]=await Promise.all([
  organization(db),s(db,"SELECT m.*,CASE WHEN m.state='active' AND EXISTS(SELECT 1 FROM spool_pending_roster_members a WHERE a.member=m.id) THEN 'admitted' ELSE COALESCE(o.status,'inert') END operatorStatus,CASE WHEN o.role='owner' THEN 'owner' ELSE m.role END role FROM spool_members m LEFT JOIN oa_operators o ON o.id=m.operator_id ORDER BY m.created,m.id").all(),
  s(db,'SELECT * FROM spool_project_grants').all(),s(db,'SELECT * FROM spool_project_teams').all(),s(db,'SELECT * FROM spool_service_accounts').all(),s(db,'SELECT * FROM spool_service_scopes').all(),s(db,'SELECT * FROM spool_member_invites').all(),
 ]);
 return c.json({organization:org,members:members.results,grants:grants.results,teams:teams.results,services:services.results,scopes:scopes.results,invites:await Promise.all(invites.results.map(async (row:any)=>({...row,state:row.state==='invited'&&members.results.some((m:any)=>m.id===row.member&&m.operatorStatus==='active')?'accepted':row.state,localLink:await localInvitationLink(c.env,c.get('teamSession'),row.id)})))});
});
memberRoutes.post('/',async c=>{
 const session=c.get('teamSession');if(session.operator.role!=='owner')return c.json({error:'Project not found'},404);
 const b=await jsonBody(c.req.raw,2048);fields(b,['id','name']);const id=identity(b.id??crypto.randomUUID(),'organization'), label=name(b.name),time=Date.now();
 if(await organization(c.env.DB))return c.json({error:'Organization already exists'},409);
 await ownerBatch(c.env.DB,session,[...newOrganization(c.env.DB,id,label,session.operator,time),auditCommit(c.env.DB)]);
 return c.json({id,name:label,created:time},201);
});
// The company agent uses the door's live sponsor and policy fences at commit.
memberRoutes.post('/projects', async c => {
 const actor = c.get('teamSession') as NativeAuthority;
 if (actor.kind !== 'agent' || !actor.context.consent || actor.operator.role !== 'owner') return c.json({error:'Owner sponsorship required'},403);
 const input = await jsonBody(c.req.raw,4096);
 return c.json(await connectProject(c.env, projectAnswers(input), actor.operator, actor),201);
});
memberRoutes.put('/',async c=>{
 const org=await organization(c.env.DB);if(!org)return c.json({error:'Organization not found'},404);
 const b=await jsonBody(c.req.raw,2048);fields(b,['name']);const label=name(b.name);
 await ownerBatch(c.env.DB,c.get('teamSession'),[s(c.env.DB,'UPDATE spool_organizations SET name=? WHERE id=?',label,org.id),auditCommit(c.env.DB)]);
 return c.json({...org,name:label});
});
memberRoutes.post('/invites',async c=>{
 const org=await organization(c.env.DB);if(!org)return c.json({error:'Create an organization first'},409);
 return c.json(await invite(c.req.raw,c.env,c.get('teamSession'),org.id,await jsonBody(c.req.raw,32768)),202);
});
memberRoutes.on(['PUT','DELETE'],'/members/:id',async c=>{
 const org=await organization(c.env.DB);if(!org)return c.json({error:'Organization not found'},404);
 return c.json(await updateMember(c.env,c.get('teamSession'),org.id,c.req.param('id'),await jsonBody(c.req.raw,32768),c.req.method==='DELETE'));
});
memberRoutes.put('/projects/:project',async c=>{
 const b=await jsonBody(c.req.raw,2048);fields(b,['team']);const team=name(b.team),project=c.req.param('project'),org=await organization(c.env.DB);
 if(!org||!await s(c.env.DB,'SELECT 1 FROM spool_project_teams WHERE project=? AND organization=?',project,org.id).first())return c.json({error:'Project not found'},404);
 await ownerBatch(c.env.DB,c.get('teamSession'),[s(c.env.DB,'UPDATE spool_project_teams SET team=? WHERE project=? AND organization=?',team,project,org.id),auditCommit(c.env.DB)]);return c.json({project,team});
});
memberRoutes.post('/transfer',async c=>{
 const session=c.get('teamSession');if(session.operator.role!=='owner')return c.json({error:'Project not found'},404);
 const b=await jsonBody(c.req.raw,2048);fields(b,['member','version']);const expected=version(b.version);
 await operatorAuth(c.env).requireStepUp(c.req.raw,'owner:transfer');
 const target=await s(c.env.DB,"SELECT m.*,o.version operator_version FROM spool_members m JOIN oa_operators o ON o.id=m.operator_id WHERE m.id=? AND m.version=? AND m.state='active' AND o.status='active' AND o.role='member' AND NOT EXISTS(SELECT 1 FROM spool_pending_roster_members a WHERE a.member=m.id)",b.member,expected).first<any>();
 if(!target)throw new AuthError('Verified member required',409);
 // The final guard belongs to the newly promoted owner; the predecessor's
 // old session intentionally ceases to authorize this very transaction.
 const { auditedBatch }=await import('../audit/context');
 await auditedBatch(c.env.DB,[authorityGuard(c.env.DB,session),
  check(c.env.DB,"EXISTS(SELECT 1 FROM spool_members m JOIN oa_operators o ON o.id=m.operator_id WHERE m.id=? AND m.version=? AND m.state='active' AND o.status='active' AND o.role='member' AND o.version=? AND NOT EXISTS(SELECT 1 FROM spool_pending_roster_members a WHERE a.member=m.id))",target.id,expected,target.operator_version),
  // Carry only currently valid keys across this authority-preserving role swap.
  // Old sessions still lose their version fence; stale or revoked keys never revive.
  s(c.env.DB,`UPDATE credentials SET minted_version=minted_version+1 WHERE revoked IS NULL
   AND ((minted_by=? AND minted_version=?) OR (minted_by=? AND minted_version=?))
   AND ${mintedByCurrentPerson}`,session.operator.id,session.operator.version,target.operator_id,target.operator_version),
  s(c.env.DB,"UPDATE oa_operators SET role='owner' WHERE id=?",target.operator_id),s(c.env.DB,"UPDATE oa_operators SET role='member' WHERE id=?",session.operator.id),
  s(c.env.DB,"UPDATE spool_members SET role='admin',version=version+1 WHERE operator_id=?",session.operator.id),auditCommit(c.env.DB),s(c.env.DB,'DELETE FROM spool_authority_guards')]);
 return c.json({transferred:true,signInRequired:true});
});
memberRoutes.route('/services',serviceRoutes);
