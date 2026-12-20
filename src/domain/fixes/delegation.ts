import type { Bindings } from '../../auth/bindings';
import type { Principal, ToolContext } from '../../modules/agent-door/index.ts';
import { hash } from '../privacy';
import { auditCommit } from '../audit/context';
import { ownerWrites } from '../owner-router';
import { connection, publicConnection } from './connection';

type Actor = Pick<Principal | ToolContext,'person'|'agent'|'clientId'|'consent'>;
const identity = (actor: Actor) => [actor.person.id,actor.agent.id,actor.clientId??null,actor.consent??null];
const custody = `FROM fix_workflows f JOIN spool_agent_custody c ON c.kind='fix' AND c.id=f.id AND c.project=f.project`;
const matches = `json_extract(c.principal,'$.person.id')=? AND json_extract(c.principal,'$.agent.id')=?
 AND json_extract(c.principal,'$.clientId') IS ? AND json_extract(c.principal,'$.consent') IS ?`;
const live = `NOT EXISTS(SELECT 1 FROM restored_work h WHERE h.project=f.project AND h.kind='fix' AND h.record=f.id)`;

// The scope comes entirely from a real proposal, its originating Business
// actor and the serving installation. Never accept selectors from the form.
const subject = "CASE WHEN o.role='owner' THEN b.owner_id ELSE t.business_id END";
const candidate = `SELECT f.id,f.project,f.revision,lower(json_extract(f.grant_spec,'$.repository')) repository,
 json_extract(f.grant_spec,'$.base') base,a.id agent,a.sponsor,json_extract(c.principal,'$.clientId') client,
 json_extract(c.principal,'$.consent') consent,json_extract(b.document,'$.business') business,
 json_extract(b.document,'$.sub') installation,json_extract(b.document,'$.iss') issuer,${subject} subject
 ${custody}
 JOIN agent_door_agents a ON a.id=json_extract(c.principal,'$.agent.id') AND a.revoked=0 AND a.sponsor=json_extract(c.principal,'$.person.id')
 JOIN oa_operators o ON o.id=a.sponsor AND o.status='active'
 JOIN bs_settings b ON b.singleton=1 AND b.stopped=0
 LEFT JOIN bs_team t ON t.operator_id=o.id AND t.state='active'
 JOIN agent_door_state p ON p.id=1 AND p.local_paused=0
 WHERE f.project=? AND f.id=? AND ${live} AND ${subject} IS NOT NULL
 AND ((o.role='owner' AND EXISTS(SELECT 1 FROM oa_bootstrap WHERE claim_id=o.id))
 OR (o.role<>'owner' AND EXISTS(SELECT 1 FROM spool_members m JOIN spool_project_teams g ON g.organization=m.organization
 WHERE m.operator_id=o.id AND m.role='admin' AND m.state='active' AND g.project=f.project)))
 AND json_extract(p.envelope,'$.business')=json_extract(b.document,'$.business') AND json_extract(p.envelope,'$.paused')=0
 AND json_extract(p.envelope,'$.exp')*1000>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 AND json_extract(c.principal,'$.clientId') IS NOT NULL AND json_extract(c.principal,'$.consent') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM json_each(p.envelope,'$.revoked.agents') WHERE value=a.id)
 AND NOT EXISTS(SELECT 1 FROM json_each(p.envelope,'$.revoked.consents') WHERE value=json_extract(c.principal,'$.consent'))`;
const target = `d.project=x.project AND d.repository=x.repository AND d.base=x.base AND d.sponsor=x.sponsor
 AND d.agent=x.agent AND d.client=x.client AND d.consent=x.consent`;
const generation = `(SELECT COUNT(*) FROM fix_delegations d WHERE ${target})`;
const available = `NOT EXISTS(SELECT 1 FROM fix_delegations d WHERE ${target} AND d.revoked IS NULL)`;
function binding(env:Bindings) {
 const link=connection(env);
 return link.state==='configured' && !link.demo && env.RER_OWNER_CLAIM_INSTALLATION_ID && env.RER_OWNER_CLAIM_ISSUER
  ? [JSON.stringify(publicConnection(link)),env.RER_OWNER_CLAIM_INSTALLATION_ID,env.RER_OWNER_CLAIM_ISSUER] : null;
}

export async function delegationOffer(env:Bindings,row:any) {
 const bound=binding(env);
 if (!bound || row.approved!==null || row.pull_number) return null;
 const scope=await env.DB.prepare(`SELECT x.*,${generation} generation FROM (${candidate}) x
  WHERE installation=? AND issuer=? AND ${available}`).bind(row.project,row.id,bound[1],bound[2]).first<any>();
 if (!scope) return null;
 return {confirmation:await hash(JSON.stringify([bound,scope])),client:scope.client,business:scope.business,
  consent:scope.consent,subject:scope.subject,generation:scope.generation};
}

export async function delegate(c:any,env:Bindings,row:any,body:any) {
 const session=c.get('ownerSession'), offer=await delegationOffer(env,row), bound=binding(env);
 if (!offer || !bound || body.confirmation!==offer.confirmation || body.revision!==row.revision || body.untilWithdrawn!==true)
  return c.json({error:'Review the current proposal, preparing agent and connection before delegating.'},409);
 const id=crypto.randomUUID(), now=Date.now();
 const [created]=await ownerWrites(c,[
  env.DB.prepare(`INSERT INTO fix_delegations(id,reference,project,workflow,person,name,created,connection,agent,sponsor,client,consent,subject,business,installation,issuer,repository,base)
   SELECT ?,?,x.project,x.id,?,?,?,?,x.agent,x.sponsor,x.client,x.consent,x.subject,x.business,x.installation,x.issuer,x.repository,x.base
   FROM (${candidate}) x WHERE x.revision=? AND x.installation=? AND x.issuer=? AND x.business=? AND x.subject=? AND ${generation}=? AND ${available}`)
   .bind(id,crypto.randomUUID(),session.operator.id,session.operator.displayName,now,bound[0],row.project,row.id,row.revision,bound[1],bound[2],offer.business,offer.subject,offer.generation),
  auditCommit(env.DB,'changes()=1'),
 ]);
 return created.meta.changes ? c.json({id,created:now},201) : c.json({error:'Permission or workflow changed. Refresh before deciding.'},409);
}

export async function projectDelegations(env:Bindings,project:string) {
 const rows=await env.DB.prepare(`SELECT d.id,d.workflow,d.repository,d.base,d.agent,d.sponsor,d.client,d.consent,d.business,d.name,d.created,d.connection,
  json_extract(c.actor,'$.label') label FROM fix_delegations d LEFT JOIN spool_agent_custody c ON c.kind='fix' AND c.project=d.project AND c.id=d.workflow
  WHERE d.project=? AND d.revoked IS NULL ORDER BY d.created DESC`).bind(project).all<any>();
 return rows.results.map(r=>({...r,connection:JSON.parse(r.connection),connectionMatches:r.connection===binding(env)?.[0]}));
}

export async function withdraw(c:any,env:Bindings) {
 const [updated]=await ownerWrites(c,[
  env.DB.prepare('UPDATE fix_delegations SET revoked=?,revoked_by=? WHERE project=? AND id=? AND revoked IS NULL')
   .bind(Date.now(),c.get('ownerSession').operator.id,c.req.param('project'),c.req.param('id')),
  auditCommit(env.DB,'changes()=1'),
 ]);
 return updated.meta.changes ? c.json({withdrawn:true}) : c.json({error:'Active permission not found'},404);
}

// Used by discovery, native proof verification (including deferred approvals),
// the revision claim and the durable send boundary. The proof is a selector,
// never authority by itself. Exact approvals take precedence once recorded.
export function repositoryProof(env:Bindings,project:string,id:string,actor:Actor,reference?:string) {
 const bound=binding(env);
 const sql=`SELECT 'exact' kind,a.reference,a.name,a.person,a.created,NULL delegation
  ${custody} JOIN spool_native_approvals a ON a.kind='fix' AND a.id=f.id AND a.project=f.project
  WHERE f.project=? AND f.id=? AND ${matches} AND ${live} AND a.reference IS NOT NULL AND a.created=f.approved AND f.expires>?
  AND EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=a.person AND o.status='active' AND (o.role='owner' OR EXISTS(
   SELECT 1 FROM spool_members m JOIN spool_project_teams g ON g.organization=m.organization WHERE m.operator_id=o.id AND m.role='admin' AND m.state='active' AND g.project=f.project)))
  ${bound ? `UNION ALL SELECT 'standing',d.reference,d.name,d.person,d.created,d.id
  FROM (${candidate} AND ${matches} AND f.approved IS NULL) x JOIN fix_delegations d ON ${target}
  JOIN oa_operators owner ON owner.id=d.person AND owner.status='active' AND owner.role='owner'
  WHERE d.revoked IS NULL AND d.business=x.business AND d.subject=x.subject AND d.installation=x.installation AND d.issuer=x.issuer
  AND d.connection=? AND d.installation=? AND d.issuer=?` : ''}`;
 const query=`SELECT * FROM (${sql}) WHERE reference IS NOT NULL${reference===undefined?'':' AND reference=?'}`;
 const args=[project,id,...identity(actor),Date.now(),...bound?[project,id,...identity(actor),...bound]:[],...reference===undefined?[]:[reference]];
 return {
  read:()=>env.DB.prepare(query).bind(...args).first<{kind:'exact'|'standing';reference:string;person:string;name:string;created:number;delegation:string|null}>(),
  guard:()=>env.DB.prepare(`INSERT INTO spool_authority_guards SELECT CASE WHEN EXISTS(${query}) THEN 1 ELSE 0 END`).bind(...args),
 };
}
