import { ensureReleaseOrderKeys,releaseOrderKeyStatement } from './order';
import { normalize,scrub,type Envelope } from '../privacy';
import { sentryRelease,releaseVersionKey } from './identity';
import { decodeReleasePolicy,releasePolicyStatement,autoReleaseAllowed,releasePolicyFence } from './policy';
import { shaReleaseStatement } from '../commits/register';
export async function prepareRelease(db:D1Database,project:string,input:Envelope,sentryIntake:boolean,updateOrder=true){
 if(updateOrder)await ensureReleaseOrderKeys(db,project);
 const sentry=sentryIntake&&!!input.sentry,jobs:D1PreparedStatement[]=[],notes:string[]=input.sentry?.truncation.some(n=>n.path==='release'&&n.reason==='invalid_release_name')?['invalid_release_name']:[];let event=input;
 const reads=[releasePolicyStatement(db,project)];
 if(event.release)reads.push(db.prepare(`SELECT r.created,
  CASE WHEN EXISTS(SELECT 1 FROM release_metadata m WHERE m.project=r.project AND m.release=r.name)
   THEN EXISTS(SELECT 1 FROM release_builds b WHERE b.project=r.project AND b.release=r.name AND b.build=?1 AND b.registered=1)
   ELSE r.build=?1 END AS registered_build
  FROM releases r WHERE r.project=?2 AND r.name=?3`).bind(event.build,project,event.release));
 const [policy,registration]=await db.batch(reads);
 const snapshot=decodeReleasePolicy(policy.results[0] as Parameters<typeof decodeReleasePolicy>[0]);
 const existing=(registration?.results[0] as {created:number;registered_build:number}|undefined);
 if(!sentry||snapshot.policy.order==='registered'){
  if(!event.release)return {refusal:'missing_release_register_required'};
  if(!existing?.registered_build)return {refusal:'unregistered_release_or_build'};
 }else{
  const identity=sentryRelease(event.release||undefined);
  if(!identity.name&&event.release)notes.push('invalid_release_name');
  if(identity.name&&!existing&&!autoReleaseAllowed(identity.name,snapshot.policy)){identity.name='';notes.push('automatic_release_pattern')}
  if(identity.name!==event.release)event=normalize({...event,release:identity.name,sentry:{...event.sentry!,release:identity.name||undefined,truncation:[...event.sentry!.truncation,...notes.map(reason=>({path:'release',reason}))],tags:Object.fromEntries(Object.entries(event.sentry?.tags??{}).filter(([key])=>key!=='release'))}});
  if(event.release){
   const time=Date.now(),sdk=scrub(JSON.stringify(event.sentry?.sdk??{}));
   jobs.push(db.prepare('INSERT INTO releases(project,name,seq,build,created) SELECT ?,?,COALESCE(MAX(seq),0)+1,?,? FROM releases WHERE project=? HAVING NOT EXISTS(SELECT 1 FROM releases WHERE project=? AND name=?)').bind(project,event.release,event.build,time,project,project,event.release));
   jobs.push(db.prepare('INSERT INTO release_metadata(project,release,first_seen,environment,sdk,auto_created,version_key) SELECT ?,?,?,?,?,?,? ON CONFLICT(project,release) DO NOTHING').bind(project,event.release,existing?.created??time,event.environment,sdk,existing?0:1,releaseVersionKey(event.release)));
   jobs.push(releaseOrderKeyStatement(db,project,event.release));
   jobs.push(db.prepare('INSERT INTO release_builds VALUES(?,?,?,0) ON CONFLICT DO NOTHING').bind(project,event.release,event.build));
   if(!existing&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(event.release))jobs.push(shaReleaseStatement(db,project,event.release,time));
  }
 }
 return {event,policyRevision:snapshot.revision,jobs:[releasePolicyFence(db,project,snapshot.revision),...jobs],notes};
}
