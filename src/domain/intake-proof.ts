import { Hono } from 'hono';
import type { Bindings } from '../auth/bindings';
import { readInput } from '../modules/operator-auth/input.mjs';
import { authorizeIngestDigest, captureFilterMatches, ingestBatch, ingestFailure, stmt } from './admission';
import { nativeWrite, requestAuthority } from './agent-door/native-authority';
import { prepareNativeEvent } from './ingest-api';
import { fields } from './members/input';
import { authorityGuard } from './owner-authority';
import { identity } from './privacy';
import { canManageProjectKey } from './project-key-authority';
import { prepareRelease } from './releases/admission';

export const intakeProofRoutes = new Hono<{Bindings:Bindings}>();
intakeProofRoutes.post('/:project/intake-proof', async c => {
 const project = identity(c.req.param('project'),'project');
 const session = await requestAuthority(c.req.raw,c.env,undefined,project);
 if (!session) return c.json({error:'Sign in required'},401);
 if (!nativeWrite(c.req.raw,c.env)) return c.json({error:'Same-origin required'},403);
 if (!canManageProjectKey(session,'ingest')) return c.json({error:'Project not found'},404);

 const input = await readInput(c.req.raw);
 fields(input,['ingestKeySha256','release','build']);
 if (typeof input.ingestKeySha256 !== 'string' || !/^[0-9a-f]{64}$/.test(input.ingestKeySha256)) {
  return c.json({error:'invalid_ingest_key_sha256'},400);
 }
 const release = identity(input.release,'release'), build = identity(input.build,'build');
 const auth = await authorizeIngestDigest(c,project,async () => input.ingestKeySha256,false);
 if ('response' in auth) {
  const {reason} = await auth.response.json<{reason:string}>();
  return c.json({error:reason},422);
 }
 const {scope} = auth, db = c.env.DB;
 const sampleId = crypto.randomUUID();
 const {event,privacy} = await prepareNativeEvent(c.env,project,{
  version:1,eventId:sampleId,release,build,environment:'spool-test',
  type:'SpoolIntakeCheck',message:'Synthetic intake check',
  frames:[{file:'spool-intake-check.js',line:1,column:1,function:'verifyIntake'}],
 });
 const filters = captureFilterMatches(c,scope,event);
 if (filters.length) return c.json({error:'inbound_filter',filters},422);
 const registration = await prepareRelease(db,project,event,false,false);
 if (registration.refusal) return c.json({error:registration.refusal},422);

 // Commit the authority and validation fences only. Without a retained event
 // neither immediate admission nor deferred alert evaluation sees this sample.
 try {
  await ingestBatch(c,scope,[
   authorityGuard(db,session),
   ...privacy.fences,
   ...registration.jobs!,
   stmt(db,'INSERT INTO spool_authority_guards(ok) SELECT EXISTS(SELECT 1 FROM projects WHERE id=?)',project),
  ]);
 } catch (error) {
  return ingestFailure(c,scope,error);
 }
 return c.json({outcome:'verified',project,release,build,sampleId,checkedAt:new Date().toISOString()});
});
