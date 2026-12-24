import { createDeliveryEventIntake, createD1EventStore } from '../../modules/mail/src/events/index.mjs';
import { auditCommit, auditContextStatements } from '../audit/context';
import { auditLabels, serviceBinding, subjectBinding } from '../audit/identity';
import { statement as s, type AlertEnvironment } from './types';

/** Records what the mail provider reported, up to `limit` receipts in three calls; each keeps an audit fact of its own. */
export async function projectProviderEvents(env:AlertEnvironment,limit=200) {
 // Also repairs a crash between Base's idempotent receipt and this safe projection: a receipt
 // stays pending (migration 0121) until its projection commits or its delivery is gone.
 const rows=(await s(env.DB,`SELECT p.event_namespace,p.event_id,r.event_json,EXISTS(SELECT 1 FROM alert_history h
   WHERE h.project=json_extract(r.event_json,'$.eventNamespace') AND h.id=json_extract(r.event_json,'$.deliveryId') AND h.channel='mail' AND h.historical=0) known FROM alert_provider_pending p
  CROSS JOIN rer_mail_event_receipts r WHERE r.provider='sendgrid' AND r.tenant_id='spool' AND r.event_namespace=p.event_namespace AND r.event_id=p.event_id
  ORDER BY p.event_namespace,p.event_id LIMIT ?`,limit).all<any>()).results.map(row=>({...row,event:JSON.parse(row.event_json)}));
 if(!rows.length)return;
 const [actor,...labels]=await auditLabels(env.DB,[serviceBinding('mail'),...rows.flatMap(({event})=>[
  subjectBinding('delivery',event.deliveryId,event.eventNamespace),subjectBinding('project',event.eventNamespace,event.eventNamespace)])]);
 await env.DB.batch(rows.flatMap(({event:e,...row},k)=>{
  const projected=s(env.DB,'DELETE FROM alert_provider_pending WHERE event_namespace=? AND event_id=?',row.event_namespace,row.event_id);
  if(!row.known)return [projected];
  const [open,close]=auditContextStatements(env.DB,{actor:{kind:'service',label:actor},action:'notification.attempt',subject:{kind:'delivery',label:labels[2*k]},projectLabel:labels[2*k+1]});
  return [open,s(env.DB,`INSERT INTO alert_provider_events VALUES(?,?,?,?,?,?,?) ON CONFLICT(event_id) DO NOTHING`,e.eventId,e.eventNamespace,e.deliveryId,e.type,e.type==='dropped'?'dropped':e.status,e.occurredAt,env.ALERT_EVENT_PROVENANCE==='fixture'?'fixture':'sendgrid'),
   auditCommit(env.DB,'changes()>0'),projected,close];
 }));
}
export async function providerEventResponse(request:Request,env:AlertEnvironment):Promise<Response|null> {
 const match=/^\/api\/alert-events\/sendgrid\/([a-zA-Z0-9._-]+)$/.exec(new URL(request.url).pathname);if(!match)return null;
 if(request.method!=='POST')return new Response('Method not allowed',{status:405});
 if(!env.SENDGRID_EVENT_PUBLIC_KEY)return Response.json({error:'Signed event intake is not configured'},{status:503});
 const project=match[1],reader=request.body?.getReader();if(!reader)return new Response('Body required',{status:400});
 const chunks:Uint8Array[]=[];let size=0;
 for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>262144){await reader.cancel();return new Response('Too large',{status:413})}chunks.push(part.value)}
 const rawBody=new Uint8Array(size);let offset=0;for(const c of chunks){rawBody.set(c,offset);offset+=c.length}
 try {
  const intake=createDeliveryEventIntake({provider:'sendgrid',tenantId:'spool',eventNamespace:project,key:env.SENDGRID_EVENT_PUBLIC_KEY,store:createD1EventStore({db:env.DB}),
   async authorize(e:any){
    if(!e.deliveryId)return false;
    const job=await s(env.DB,`SELECT j.message FROM alert_mail_jobs j JOIN alert_history h ON h.id=j.id AND h.project=j.project WHERE j.project=? AND j.id=? AND h.historical=0 AND h.channel='mail' AND j.state IN ('sending','accepted','uncertain')`,project,e.deliveryId).first<any>();
    return !!job&&e.recipients.length===1&&JSON.parse(job.message).to.includes(e.recipients[0]);
   }});
  if(!('ingestWebhook' in intake))throw new Error('Invalid event intake');
  const results=await intake.ingestWebhook({rawBody,headers:request.headers});await projectProviderEvents(env);
  return Response.json({events:results.map((r:any)=>({id:r.eventId,outcome:r.outcome}))});
 }catch{return Response.json({error:'Event signature, identity or delivery refused'},{status:403})}
}
