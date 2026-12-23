import { buildSetStatements, buildFileStatement, readBuildSet } from '../source-map-builds';
import { artifactStorageRoutes, artifactCapReason } from '../source-map-storage';
import { storedBuild } from '../releases/build';
import { releaseOrderKeyStatement } from '../releases/order';
import { releaseVersionKey,releaseIdentity } from '../releases/identity';
import { mappingStatements } from '../path-mappings';
import { Hono } from 'hono';
import { deploymentInput } from '../operators/validation';
import type { Bindings } from '../../auth/bindings';
import { canonical, hash, identity } from '../privacy';
import { validateMap } from '../artifacts';
import { mapRequestLimit, mapRequestTooLarge } from '../source-map-limit';
import { packMap } from '../source-map-payload';
import { authorizeDeploy, deployBatch } from './deploy.ts';
import { sourceMapMetadata } from './map-metadata.ts';
import { commitsInput } from '../commits/input';
import { commitStatements, citationSummary } from '../commits/register';
import { readReleasePolicy } from '../releases/policy';
import { ensureShortIds } from '../short-ids/assign';
const routes=new Hono<{Bindings:Bindings}>();
routes.route('/:project/artifact-storage',artifactStorageRoutes);
const stmt=(db:D1Database,sql:string,...args:any[])=>db.prepare(sql).bind(...args);
async function readBody(request:Request,limit:number,over=(_size:number)=>'Body exceeds limit'){
  const reader=request.body?.getReader();if(!reader)throw new Error('Missing body');let size=0;const parts:Uint8Array[]=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new Error(over(Math.max(size,Number(request.headers.get('content-length'))||0)))}parts.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function failure(c:any,project:string,error:unknown){
  const auth=await authorizeDeploy(c,project);if('response' in auth)return auth.response;
  const message=String((error as Error).message);
  if(message.includes('artifact_storage_cap'))return c.json({error:await artifactCapReason(c.env.DB,project)},429);
  if(message.includes('CHECK constraint failed')||message.includes('UNIQUE constraint failed'))return c.json({error:'Existing release or artifact conflicts'},409);
  throw error;
}
routes.post('/:project/releases',async c=>{
  const project=c.req.param('project'),auth=await authorizeDeploy(c,project);if('response' in auth)return auth.response;
  // Included commits (TEAM-004) may each carry a message and author; bare SHAs carry no citation.
  const b=await readBody(c.req.raw,524288),name=releaseIdentity(b.name),build=storedBuild(b.build),db=c.env.DB,time=Date.now(),manifest=b.manifest===undefined?null:deploymentInput(b.manifest),commits=commitsInput(b.commits);
  // An automatic or imported release never said which build it ships, so its first registration does.
  if(commits.length){await readReleasePolicy(db,project);await ensureShortIds(db,project)}
  try{
    const result=await deployBatch(c,auth,[
      stmt(db,"INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM releases WHERE project=? AND name=?) OR EXISTS(SELECT 1 FROM releases WHERE project=? AND name=? AND (build=? OR EXISTS(SELECT 1 FROM release_metadata m WHERE m.project=releases.project AND m.release=releases.name AND m.auto_created=1) OR EXISTS(SELECT 1 FROM sentry_import_targets t WHERE t.kind='release' AND t.id=json_array(releases.project,releases.name)) OR EXISTS(SELECT 1 FROM release_builds b WHERE b.project=releases.project AND b.release=releases.name AND b.build=?))) THEN 1 ELSE 0 END",project,name,project,name,build,build),
      stmt(db,'INSERT INTO releases(project,name,seq,build,created) SELECT ?,?,(SELECT COALESCE(MAX(seq),0)+1 FROM releases WHERE project=?),?,? WHERE NOT EXISTS(SELECT 1 FROM releases WHERE project=? AND name=?)',project,name,project,build,time,project,name),
      stmt(db,"INSERT INTO audit SELECT ?,?,'release_registered',json_object('name',name,'build',build,'seq',seq),? FROM releases WHERE project=? AND name=? AND changes()=1",crypto.randomUUID(),project,time,project,name),
      stmt(db,"INSERT INTO release_metadata(project,release,first_seen,environment,sdk,auto_created,version_key) SELECT project,name,created,?,'{}',0,? FROM releases WHERE project=? AND name=? ON CONFLICT(project,release) DO UPDATE SET auto_created=0",manifest?.environment??'unknown',releaseVersionKey(name),project,name),
      releaseOrderKeyStatement(db,project,name),
      stmt(db,'INSERT INTO release_builds VALUES(?,?,?,1) ON CONFLICT(project,release,build) DO UPDATE SET registered=1',project,name,build),
      ...(manifest?[
       stmt(db,'INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM deployment_manifests WHERE project=? AND release=? AND environment=?) OR EXISTS(SELECT 1 FROM deployment_manifests WHERE project=? AND release=? AND environment=? AND commit_sha=? AND repository=? AND deployed_at=?) THEN 1 ELSE 0 END',project,name,manifest.environment,project,name,manifest.environment,manifest.commit_sha,manifest.repository,manifest.deployed_at),
       stmt(db,'INSERT INTO deployment_manifests VALUES(?,?,?,?,?,?,?) ON CONFLICT(project,release,environment) DO NOTHING',project,name,manifest.environment,manifest.commit_sha,manifest.repository,manifest.deployed_at,time),
       ...mappingStatements(db,project,name,build,manifest.environment,manifest.pathMappings),
       stmt(db,"INSERT INTO audit SELECT ?,?,'deployment_registered',?,? WHERE changes()=1",crypto.randomUUID(),project,JSON.stringify({release:name,environment:manifest.environment}),time),
      ]:[]),
      ...commitStatements(db,project,name,'release',commits,time),
      ...buildSetStatements(db,project,name,build,b.requiredArtifacts),
    ]);
    const row=await stmt(db,'SELECT name,build,seq FROM releases WHERE project=? AND name=?',project,name).first();
    return c.json({...row,manifest,...commits.length?{citations:await citationSummary(db,project,commits)}:{}},result[2].meta.changes?201:200);
  }catch(error){return failure(c,project,error)}
});
routes.post('/:project/artifacts',async c=>{
  const project=c.req.param('project'),auth=await authorizeDeploy(c,project);if('response' in auth)return auth.response;
  const b=await readBody(c.req.raw,mapRequestLimit,mapRequestTooLarge),release=releaseIdentity(b.release),build=storedBuild(b.build),metadata=sourceMapMetadata(b.map,b.debugId),debug=metadata.debugId;
  const map=validateMap(JSON.parse(canonical(metadata.map))),digest=await hash(map),payload=await packMap(map),db=c.env.DB;
  if(b.checksum!==undefined&&b.checksum!==digest)return c.json({error:`${b.file??debug}: checksum mismatch`},400);
  try{
    const existing=await stmt(db,'SELECT digest FROM artifacts WHERE project=? AND release=? AND build=? AND debug=?',project,release,build,debug).first<{digest:string}>();
    if(existing){await deployBatch(c,auth,existing.digest===digest?buildFileStatement(db,project,release,build,b.file,debug,digest):[]);return existing.digest===digest?c.json({digest,bytes:new TextEncoder().encode(payload).length},200):c.json({error:'Artifact identity conflicts'},409)}
    try{
      await deployBatch(c,auth,[
        stmt(db,'INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM releases WHERE project=? AND name=? AND (build=? OR EXISTS(SELECT 1 FROM release_builds b WHERE b.project=releases.project AND b.release=releases.name AND b.build=?))) THEN 1 ELSE 0 END',project,release,build,build),
        stmt(db,'INSERT INTO artifacts(project,release,build,debug,payload,digest,created,occurrence) VALUES(?,?,?,?,?,?,?,?)',project,release,build,debug,payload,digest,Date.now(),crypto.randomUUID()),
        stmt(db,'INSERT INTO audit VALUES(?,?,?,?,?)',crypto.randomUUID(),project,'artifact_uploaded',JSON.stringify({release,build,debug,digest}),Date.now()),
        ...buildFileStatement(db,project,release,build,b.file,debug,digest),
        stmt(db,'UPDATE release_metadata SET auto_created=0 WHERE project=? AND release=?',project,release),
        stmt(db,'INSERT INTO release_builds VALUES(?,?,?,1) ON CONFLICT(project,release,build) DO UPDATE SET registered=1',project,release,build),
      ]);
      return c.json({digest,bytes:new TextEncoder().encode(payload).length},201);
    }catch(error){
      const retry=await stmt(db,'SELECT digest FROM artifacts WHERE project=? AND release=? AND build=? AND debug=?',project,release,build,debug).first<{digest:string}>();
      if(retry){const current=await authorizeDeploy(c,project);if('response' in current)return current.response;await deployBatch(c,current,[]);return retry.digest===digest?c.json({digest,bytes:new TextEncoder().encode(payload).length},200):c.json({error:'Artifact identity conflicts'},409)}
      if(String(error).includes('artifact_storage_cap')){const file=typeof b.file==='string'?b.file.slice(0,1024):debug;const detail=file+': '+await artifactCapReason(db,project);await deployBatch(c,auth,[stmt(db,"INSERT INTO sentry_assemblies(project,kind,checksum,state,detail,created) VALUES(?,'artifact_bundle',?,'error',?,?) ON CONFLICT(project,kind,checksum) DO UPDATE SET detail=excluded.detail,created=excluded.created",project,(await hash(release+'\n'+build+'\n'+file)).slice(0,40),detail,Date.now())]);return c.json({error:detail,file},429)}
      throw error;
    }
  }catch(error){return failure(c,project,error)}
});
routes.post('/:project/artifact-builds/verify',async c=>{const project=c.req.param('project'),auth=await authorizeDeploy(c,project);if('response' in auth)return auth.response;const b=await readBody(c.req.raw,2048),set=await readBuildSet(c.env.DB,project,releaseIdentity(b.release),storedBuild(b.build));await deployBatch(c,auth,[]);if(!set)return c.json({error:'No required artifact set declared'},404);return set.missing.length?c.json({...set,error:'Incomplete build: '+set.missing.join(', ')},409):c.json(set)});
export default routes;
