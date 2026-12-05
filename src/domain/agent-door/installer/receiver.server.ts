import {error,json} from '../../../modules/agent-door/errors.ts';
import type {Bindings} from '../../../auth/bindings';
import {hash} from '../../privacy';
import {liveInstallerProject} from './authority';
import {issuedCredential} from './listing';
import {INSTALLER_TOKEN,installerPrincipal,issueInstallerGrant,validateInstaller} from './installer-grants';
import {deploymentMatches,installerJob,installerScopes,installerSettings} from './settings';
import type {AgentDoorOptions} from './types';

type Settings = NonNullable<ReturnType<typeof installerSettings>>;

function grantOptions(env:Bindings,door:AgentDoorOptions,settings:Settings) {
 const options: AgentDoorOptions = {...door,installer:{keys:settings.keys,
  jobs:[{id:installerJob,title:'Triage project issues',scopes:installerScopes,specialist:'triage engineer'}],
  async sponsor(){
   const row=await env.DB.prepare(`SELECT o.id FROM oa_bootstrap b JOIN oa_operators o ON o.id=b.claim_id
    WHERE b.singleton=1 AND o.role='owner' AND o.status='active'`).first<{id:string}>();
   return row ? door.people.person(row.id) : null;
  },
 }};
 validateInstaller(options);
 return options;
}

// Bound untrusted bytes before Base reads the envelope and authenticates it.
async function boundedGrantRequest(request:Request) {
 const limit=8192;
 if (Number(request.headers.get('content-length') ?? 0)>limit) return null;
 const reader=request.body?.getReader();
 if (!reader) return request;
 const bytes=new Uint8Array(limit);
 let size=0;
 try {
  for (;;) {
   const {value,done}=await reader.read();
   if (done) break;
   if (size+value.byteLength>limit) { await reader.cancel(); return null; }
   bytes.set(value,size);
   size+=value.byteLength;
  }
 } finally { reader.releaseLock(); }
 return new Request(request,{body:bytes.slice(0,size)});
}

export async function issueTriageGrant(env:Bindings,request:Request,door:AgentDoorOptions) {
 const settings=installerSettings(env);
 if (!settings || !door.trust) return new Response(null,{status:404,headers:{'cache-control':'no-store'}});
 if (!deploymentMatches(env)) return error('deployment_identity_unavailable',503);
 if (request.method!=='POST') return error('method_not_allowed',405);
 const bounded=await boundedGrantRequest(request);
 if (!bounded) return error('grant_request_invalid',413);
 const envelope=bounded.clone(),options=grantOptions(env,door,settings),db=env.DB;
 // Base calls batch only after authenticating this exact envelope. Its supersede,
 // insert and native binding commit together, or the previous grant stays live.
 options.db=new Proxy(db,{get(target,key){
  if (key==='batch') return async(statements:D1PreparedStatement[])=>{
   const {request:signed}=await envelope.json() as {request:string};
   const payload=signed.split('.')[1]!.replace(/-/g,'+').replace(/_/g,'/');
   const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
   const {exp,jti}=JSON.parse(new TextDecoder().decode(bytes)) as {exp:number;jti:string};
   const result=await db.batch([
    db.prepare(`INSERT INTO spool_installer_issue_target(singleton,project,installation,issuer,origin,key_ring,source_commit,release_version,request_expires,request_digest)
     VALUES(1,?,?,?,?,?,?,?,?,?)`).bind(settings.project,settings.installation,settings.issuer,settings.origin,settings.keyRing,env.RER_DEPLOY_SOURCE,env.RER_DEPLOY_VERSION,exp,await hash(jti)),
    ...statements,db.prepare('DELETE FROM spool_installer_issue_target WHERE singleton=1'),
   ]);
   return result.slice(1,-1);
  };
  const value=Reflect.get(target,key,target);
  return typeof value==='function'?value.bind(target):value;
 }});
 let response:Response;
 try {
  response=await issueInstallerGrant({options,tools:options.tools,now:Date.now},bounded);
 } catch (cause) {
  const message=String(cause);
  if (message.includes('installer_target_unavailable')) return error('installer_target_unavailable',409);
  if (message.includes('installer_scopes_required')) return error('installer_scopes_required',403);
  if (message.includes('grant_request_replayed')) return error('grant_request_replayed',409);
  throw cause;
 }
 if (response.status!==201) return response;
 const {grant}=await response.json() as {grant:{id:string;token:string}};
 const credential=await issuedCredential(env,grant.id);
 if (!credential) return error('installer_grant_unavailable',409);
 return json({grant:{...grant,credential,origin:settings.origin,installationId:settings.installation,sourceCommit:env.RER_DEPLOY_SOURCE,version:env.RER_DEPLOY_VERSION}},201);
}

export async function installerAgent(env:Bindings,request:Request,door:AgentDoorOptions) {
 const token=/^Bearer[ \t]+([^\s]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
 if (!token || !INSTALLER_TOKEN.test(token)) return null;
 const settings=installerSettings(env);
 if (!settings || !door.trust || !deploymentMatches(env)) return null;
 const principal=await installerPrincipal(grantOptions(env,door,settings),token);
 if (!principal?.clientId) return null;
 const project=await liveInstallerProject(env,principal.clientId,principal.person.id,principal.agent.id);
 if (!project) return null;
 return {project,sponsor:{id:principal.person.id},agent:principal.agent,scopes:principal.scopes,clientId:principal.clientId};
}
