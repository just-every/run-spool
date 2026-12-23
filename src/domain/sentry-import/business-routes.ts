import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ownerSession, ownerWrite } from '../../auth/session.server';
import { ownerClaimConfig } from '../../editor/owner-claim-config.server';
import type { ManagedBindings } from '../../editor/bindings';
import { readImportDoorHistory, writeImportDoorSettings } from '../../modules/import-kit/src/door/index.ts';
import { DoorError } from '../../modules/import-kit/src/door/protocol.ts';
import { schemaCurrent } from '../../modules/import-kit/src/door/store.ts';
import { ownerImportPredicate } from './context';
import { doorKey, importDoorResponse, openDoorAtBusinessApproval, ownerReadRequest } from './door.server';
import { jsonBody } from '../owner-router';
import type { OwnerSession } from '../owner-authority';
import { finishOwnerRead, readOwnerInventory, readOwnerPlan } from './owner-reads.server';
import { approveImportedRules } from './alert-approval';
import { importReadReasons } from './read-reasons';
import { doorRefusal } from './door-refusal';
import { importState } from '../../modules/owner-claim/import-switch.mjs';

const routes = new Hono<{Bindings:ManagedBindings;Variables:{owner:OwnerSession}}>();
routes.onError((error,c)=>{
 if (error instanceof DoorError) return c.json(doorRefusal(error),error.status as ContentfulStatusCode);
 throw error;
});
routes.use('*',async(c,next)=>{
 const session=await ownerSession(c.req.raw,c.env);
 if(!session)return c.json({error:'Owner sign-in required'},401);
 if(c.req.method!=='GET'&&!ownerWrite(c.req.raw,c.env))return c.json({error:'Same-origin owner request required'},403);
 c.header('Cache-Control','no-store');
 c.set('owner',session);
 await schemaCurrent(c.env.DB);
 await next();
});
/** Business opt-in and keys, and the history of every door import (the
 * owner's own and Business's) under the installation's permanent door key. */
const legacyPageSize=8;
function historyPage(query:Record<string,string>) {
 const negotiated=query.pages==='1';
 if(query.cursor && !negotiated)throw new DoorError('import_report_client_upgrade_required',409);
 let after:{approvedAt:string;planId:string}|undefined;
 if(query.cursor) {
  try {
   if(query.cursor.length>256)throw new Error();
   const [time,id]=JSON.parse(query.cursor);
   if(typeof time!=='string'||time.length>64||typeof id!=='string'||id.length>100)throw new Error();
   after={approvedAt:time,planId:id};
  } catch {throw new DoorError('invalid_history_cursor',400);}
 }
 return {after,negotiated};
}
async function settings(env:ManagedBindings, session:OwnerSession,page:ReturnType<typeof historyPage>,settingsWrite=false) {
 const key=await doorKey(env);
 let claim;
 try { claim=ownerClaimConfig(env); } catch { claim=null; }
 if (claim) await openDoorAtBusinessApproval(env,key);
 // With a Business link the switch on Agents answers; without one, this page's own saved choice does.
 const linked=await importState(env.DB,{key,setting:env.RER_IMPORT_DOOR});
 const enabled=linked?linked==='open'||linked==='paused':(await env.DB.prepare('SELECT enabled FROM ik_door_settings WHERE installation_id=?').bind(key).first<number>('enabled'))===1;
 const revoked=(await env.DB.prepare('SELECT kid FROM ik_door_revoked_keys WHERE installation_id=?').bind(key).all<{kid:string}>()).results.map(row=>row.kid);
 const historyPageSize=page.negotiated?2:legacyPageSize;
 const history = await readImportDoorHistory(env.DB,key,ownerImportPredicate(session),{limit:historyPageSize+1,after:page.after});
 const deferHistory=history.length>historyPageSize && !page.negotiated;
 if(deferHistory && !settingsWrite)throw new DoorError('import_report_client_upgrade_required',409);
 const last=history[historyPageSize-1];
 const historyCursor=!deferHistory && history.length>historyPageSize?JSON.stringify([last.approvedAt,last.planId]):undefined;
 const admission = await ownerReadRequest(env,session,key,history[0]?.namespace ?? 'sentry');
 const enriched = [];
 let inventory:Awaited<ReturnType<typeof readOwnerInventory>>|undefined;
 for (const entry of deferHistory?[]:history.slice(0,historyPageSize)) {
  const read = await ownerReadRequest(env,session,key,entry.namespace);
  if(!read.options.indexedLineage)inventory??=await readOwnerInventory(read);
  enriched.push({...entry,...await readOwnerPlan(read,entry.planId,read.options.indexedLineage?undefined:inventory)});
 }
 await finishOwnerRead(admission);
 return {configured:!!claim,enabled,
  routeState:{projectRequired:false}, reasonLabels:importReadReasons,
  keys:[...new Set([...Object.keys(claim?.publicKeys??{}),...revoked])].map(kid=>({kid,revoked:revoked.includes(kid),
   name:null,nameReasonCode:'key_metadata_not_provided',createdAt:null,createdAtReasonCode:'key_metadata_not_provided'})),
  history:enriched,...deferHistory?{historyComplete:false,historyError:'import_report_client_upgrade_required'}:{},...historyCursor?{historyCursor}:{}};
}
routes.get('/',async c=>c.json(await settings(c.env,c.get('owner'),historyPage(c.req.query()))));
routes.post('/',async c=>{
 const input=await jsonBody(c.req.raw,10_000);
 if(Object.keys(input).some(k=>!['enabled','revokedKids'].includes(k))||typeof input.enabled!=='boolean'||
  (input.revokedKids!==undefined&&(!Array.isArray(input.revokedKids)||input.revokedKids.some((kid:unknown)=>typeof kid!=='string'))))return c.json({error:'Invalid settings'},400);
 // Business grants need RER's trusted key ring; turning them off never does.
 if(input.enabled){try{ownerClaimConfig(c.env)}catch{return c.json({error:'Owner-claim trust configuration required'},409)}}
 const page=historyPage(c.req.query());
 await writeImportDoorSettings(c.env.DB,await doorKey(c.env),input,ownerImportPredicate(c.get('owner')));
 return c.json(await settings(c.env,c.get('owner'),page,true));
});
routes.post('/:planId/alert-rules',async c=>{
 const input=await jsonBody(c.req.raw,1024);
 if(Object.keys(input).join()!=='fingerprint'||typeof input.fingerprint!=='string'||! /^[a-f0-9]{64}$/.test(input.fingerprint))return c.json({error:'Reviewed import required'},400);
 const planId=c.req.param('planId'),key=await doorKey(c.env),session=c.get('owner');
 const plan=await c.env.DB.prepare('SELECT namespace FROM ik_door_plans WHERE id=? AND installation_id=?').bind(planId,key).first<{namespace:string}>();
 if(!plan)return c.json({error:'Import not found'},404);
 const request=await ownerReadRequest(c.env,session,key,plan.namespace);
 return c.json(await approveImportedRules(c.env.DB,request,session,planId,input.fingerprint));
});
/** Undo from history is one bounded step of the door's own undo, as the owner,
 * whichever authority approved the import and whether or not Business is on. */
routes.post('/:planId/undo',async c=>{
 const plan=await c.env.DB.prepare('SELECT namespace FROM ik_door_plans WHERE id=? AND installation_id=?').bind(c.req.param('planId'),await doorKey(c.env)).first<{namespace:string}>();
 if(!plan)return c.json({error:'Import not found'},404);
 const headers=new Headers(c.req.raw.headers);headers.delete('Content-Length');headers.set('Content-Type','application/json');headers.set('X-Import-Source',plan.namespace);
 const response=await importDoorResponse(new Request(new URL('/api/operator/import/undo',c.req.url),{method:'POST',headers,body:JSON.stringify({planId:c.req.param('planId')})}),c.env);
 return response!;
});
export default routes;
