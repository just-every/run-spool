import { dispatchStanding } from '../agent-door/standing';
import type { Bindings } from '../../auth/bindings';
import { sendSlack, slackEndpoint } from './slack.server';
import { sendOncall } from './oncall-send.server';
import type { WireResponse, Outcome } from '../../modules/integrations/core/types';
import { demoEffect } from '../../modules/demo/index.mjs';
import { D1SqlDatabase } from '../../modules/integrations/core/database';
import { IntegrationsRepository } from '../../modules/integrations/core/repository';
import { DeliveryService } from '../../modules/integrations/core/delivery';
import { createWebhookProtocol } from '../../modules/integrations/core/webhook';
import type { WireRequest } from '../../modules/integrations/core/types';
import { authorizedDestination, destinationHash, findDestination, keyBytes } from './destinations.server';
import { namespace, statement as s } from './types';
import { auditLabels, serviceBinding, subjectBinding } from '../audit/identity';
import { isOncall } from './oncall';
import { recordAudit } from '../audit/record';
import type { AlertEnvironment, Intent } from './types';

export function webhookService(env:AlertEnvironment,project:string,now:()=>number,door?:()=>boolean) {
 const repository=new IntegrationsRepository(new D1SqlDatabase(env.DB),namespace(project));
 const claims=new WeakMap<WireRequest,string>(),classified=new WeakMap<WireResponse,Outcome>();
 const protocol=createWebhookProtocol({
  async resolveDestination(id){if(!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');return (await findDestination(env,project,id,'webhook')).url!},
  async signingKey(envelope){
   const intent=await s(env.DB,'SELECT * FROM alert_intents WHERE project=? AND id=? AND destination=? AND channel=\'webhook\'',project,envelope.id,envelope.destinationId).first<Intent>();
   if(!intent||intent.body!==envelope.body||intent.event!==envelope.event||envelope.tenant!==namespace(project))throw new Error('delivery_authority');
   return keyBytes((await authorizedDestination(env,intent)).key);
  },
 });
 const service=new DeliveryService({repository,now,hashDestination:url=>destinationHash(env,url),
  protocols:[{...protocol,async prepare(envelope,time){
   // Bind this exact request to the attempt that prepared it. This stays local;
   // neither the signed interface nor Base's copied transport is changed.
   const attempt=await repository.get(envelope.id);
   let wire:WireRequest;
   if(isOncall(envelope.destinationId)||(await findDestination(env,project,envelope.destinationId,'webhook')).kind==='slack'){
    const intent=await s(env.DB,"SELECT * FROM alert_intents WHERE project=? AND id=? AND destination=? AND channel='webhook'",project,envelope.id,envelope.destinationId).first<Intent>();
    if(!intent||intent.body!==envelope.body||intent.event!==envelope.event||envelope.tenant!==namespace(project))throw new Error('delivery_authority');const destination=await authorizedDestination(env,intent);
    if(destination.kind!=='oncall'&&!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');
    wire={url:destination.kind==='oncall'?destination.endpoint:slackEndpoint,headers:{'content-type':'application/json','webhook-id':envelope.id},body:envelope.body};
   }else wire=await protocol.prepare(envelope,time);
   if(attempt?.state==='sending'&&attempt.claim)claims.set(wire,attempt.claim);
   return wire;
  },classify(response,time){return classified.get(response)??protocol.classify(response,time)}}],
  transport:{async send(request){
   const claim=claims.get(request);if(!claim)throw new Error('delivery_authority');
   const intent=await s(env.DB,'SELECT * FROM alert_intents WHERE project=? AND id=?',project,request.headers['webhook-id']).first<Intent>();
   if(!intent)throw new Error('delivery_authority');const destination=await findDestination(env,project,intent.destination,'webhook');
   if(destination.kind!=='oncall'&&!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');
   // Reading the destination can yield after Base's last claim check. Fence again, with the rule's
   // authority, after that await, and check the clock after the final database round trip.
   const authority=await s(env.DB,`SELECT d.claim_until FROM integration_deliveries d
    JOIN alert_intents i ON i.id=d.id AND d.namespace='spool.'||i.project
    JOIN alert_rules r ON r.id=i.rule_id AND r.project=i.project AND r.revision=i.rule_revision AND r.enabled=1 AND r.channel=i.channel AND r.destination=i.destination
    WHERE d.namespace=? AND d.id=? AND d.state='sending' AND d.claim=? AND d.claim_until>?`,namespace(project),intent.id,claim,now()).first<{claim_until:number}>();
   if(!authority||authority.claim_until<=now())throw new Error('delivery_authority');
   // The attempt is an effect outside this database: `started` before it, one outcome after.
   const [actor,subject]=await auditLabels(env.DB,[serviceBinding(destination.kind==='slack'?'slack':'webhook'),subjectBinding('delivery',intent.id)]);
   const fact={source:'service' as const,actor:{kind:'service' as const,label:actor},action:'notification.attempt' as const,subject:{kind:'delivery' as const,label:subject}};
   await recordAudit(env.DB,{...fact,outcome:'started'});
   if(destination.kind==='oncall'){
    const result=await sendOncall(destination,request.body,now);classified.set(result.response,result.outcome);
    await recordAudit(env.DB,{...fact,outcome:result.outcome.kind==='accepted'?'accepted':'failed'});return result.response;
   }
   let response;
   try{
    if(destination.kind==='slack'){const result=await sendSlack(env,destination,JSON.parse(intent.body),now);response=result.response;classified.set(response,result.outcome);await s(env.DB,'UPDATE alert_history SET code=? WHERE project=? AND id=?',result.outcome.code,project,intent.id).run();if(result.messageId)await s(env.DB,'UPDATE slack_delivery_meta SET message_id=? WHERE project=? AND delivery_id=?',result.messageId,project,intent.id).run();await recordAudit(env.DB,{...fact,outcome:result.outcome.kind==='accepted'?'accepted':result.outcome.kind==='uncertain'?'uncertain':'failed'});return response;}
    response=await demoEffect(() => env.INTEGRATION_EGRESS!.send(request), () => ({ status: 204, headers: {}, body: '' }));
   }catch(error){if(destination.kind==='slack')await s(env.DB,'UPDATE alert_history SET code=? WHERE project=? AND id=?',(error as Error).message==='slack_timeout'?'slack_timeout':'slack_transport_failed',project,intent.id).run();await recordAudit(env.DB,{...fact,outcome:'uncertain'});throw error}
   await s(env.DB,`UPDATE alert_history SET code=? WHERE id=? AND project=?`,'http_'+response.status+'_signature_sent',intent.id,project).run();
   await recordAudit(env.DB,{...fact,outcome:response.status>=200&&response.status<300?'accepted':'failed'});
   return response;
  }},
 });
 const dispatch=service.dispatch.bind(service);
 service.dispatch=async id=>{if((await dispatchStanding(env as Bindings&AlertEnvironment,'alert-webhook',id,now,undefined,door)).owned)return repository.get(id);return dispatch(id);};
 return service;
}
