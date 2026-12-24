import { dispatchStanding } from '../agent-door/standing';
import type { Bindings } from '../../auth/bindings';
import { sendSlack, slackEndpoint } from './slack.server';
import { sendOncall } from './oncall-send.server';
import type { Delivery, Envelope, WireResponse, Outcome } from '../../modules/integrations/core/types';
import { demoEffect } from '../../modules/demo/index.mjs';
import { D1SqlDatabase } from '../../modules/integrations/core/database';
import { IntegrationsRepository } from '../../modules/integrations/core/repository';
import { DeliveryService } from '../../modules/integrations/core/delivery';
import { createWebhookProtocol } from '../../modules/integrations/core/webhook';
import type { WireRequest } from '../../modules/integrations/core/types';
import { destinationHash, findDestination, keyBytes, type Destination } from './destinations.server';
import { namespace, statement as s } from './types';
import { auditLabelFromLookup, auditLabelStatements, serviceBinding, subjectBinding } from '../audit/identity';
import { auditStatement, recordAudit } from '../audit/record';
import type { AlertEnvironment, Intent } from './types';

// Base's reading of a signed webhook's answer. It uses neither the address nor the key.
const {classify}=createWebhookProtocol({resolveDestination:async()=>'',signingKey:async()=>new Uint8Array(32)});

export function webhookService(env:AlertEnvironment,project:string,now:()=>number,door?:()=>boolean) {
 const repository=new IntegrationsRepository(new D1SqlDatabase(env.DB),namespace(project));
 // A minute run may make 50 database calls, and a page that left must still be recorded. So what one attempt needs is
 // read once: the row Base reads right after its claim, then the intent with its rule, then the destination.
 let last:Delivery|null=null;const read=repository.get.bind(repository);
 repository.get=async id=>last=await read(id);
 type Attempt={claim?:string;intent:Intent;destination:Destination};
 const attempts=new WeakMap<WireRequest,Attempt>(),classified=new WeakMap<WireResponse,Outcome>();
 const authorized=async(envelope:Envelope)=>{
  const intent=await s(env.DB,`SELECT i.*,EXISTS(SELECT 1 FROM alert_rules r WHERE r.project=i.project AND r.id=i.rule_id AND r.revision=i.rule_revision AND r.enabled=1 AND r.channel=i.channel AND r.destination=i.destination) allowed
   FROM alert_intents i WHERE i.project=? AND i.id=? AND i.destination=? AND i.channel='webhook'`,project,envelope.id,envelope.destinationId).first<Intent&{allowed:number}>();
  if(!intent||intent.body!==envelope.body||intent.event!==envelope.event||envelope.tenant!==namespace(project))throw new Error('delivery_authority');
  if(!intent.allowed)throw new Error('rule_revoked');
  const destination=await findDestination(env,project,intent.destination,'webhook');
  if(destination.kind!=='oncall'&&!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');
  return {intent,destination};
 };
 const service=new DeliveryService({repository,now,hashDestination:url=>destinationHash(env,url),
  protocols:[{id:'webhook',async prepare(envelope,time){
   // Bind this exact request to the attempt that prepared it. This stays local;
   // neither the signed interface nor Base's copied transport is changed.
   const claim=last?.id===envelope.id&&last.state==='sending'?last.claim:null,{intent,destination}=await authorized(envelope);
   const wire:WireRequest=destination.kind==='oncall'||destination.kind==='slack'
    ?{url:destination.kind==='oncall'?destination.endpoint:slackEndpoint,headers:{'content-type':'application/json','webhook-id':envelope.id},body:envelope.body}
    :await createWebhookProtocol({resolveDestination:async()=>destination.url!,signingKey:async()=>keyBytes(destination.key)}).prepare(envelope,time);
   attempts.set(wire,{...claim?{claim}:{},intent,destination});
   return wire;
  },classify(response,time){return classified.get(response)??classify(response,time)}}],
  transport:{async send(request){
   const attempt=attempts.get(request);if(!attempt?.claim)throw new Error('delivery_authority');
   const {intent,destination:prepared,claim}=attempt;
   const labels=await Promise.all([serviceBinding(prepared.kind==='slack'?'slack':'webhook'),subjectBinding('delivery',intent.id)].map(binding=>auditLabelStatements(env.DB,binding)));
   const destination=await findDestination(env,project,intent.destination,'webhook');
   if(destination.kind!=='oncall'&&!env.INTEGRATION_EGRESS)throw new Error('egress_unconfigured');
   // Reading the destination can yield after Base's last claim check. Fence again, with the rule's
   // authority, after that await, and check the clock after the final database round trip.
   const [authority,...labelled]=await env.DB.batch([s(env.DB,`SELECT d.claim_until FROM integration_deliveries d
    JOIN alert_intents i ON i.id=d.id AND d.namespace='spool.'||i.project
    JOIN alert_rules r ON r.id=i.rule_id AND r.project=i.project AND r.revision=i.rule_revision AND r.enabled=1 AND r.channel=i.channel AND r.destination=i.destination
    WHERE d.namespace=? AND d.id=? AND d.state='sending' AND d.claim=? AND d.claim_until>?`,namespace(project),intent.id,claim,now()),...labels.flat()]);
   const until=(authority.results[0] as {claim_until:number}|undefined)?.claim_until;
   if(!until||until<=now())throw new Error('delivery_authority');
   // The attempt is an effect outside this database: `started` before it, one outcome after.
   const [actor,subject]=[labelled[1],labelled[3]].map(auditLabelFromLookup);
   const fact={source:'service' as const,actor:{kind:'service' as const,label:actor},action:'notification.attempt' as const,subject:{kind:'delivery' as const,label:subject}};
   const ended=(outcome:'accepted'|'failed'|'uncertain',...facts:D1PreparedStatement[])=>env.DB.batch([...facts,auditStatement(env.DB,{...fact,outcome})]);
   const code=(value:string)=>s(env.DB,'UPDATE alert_history SET code=? WHERE project=? AND id=?',value,project,intent.id);
   await recordAudit(env.DB,{...fact,outcome:'started'});
   if(destination.kind==='oncall'){
    const result=await sendOncall(destination,request.body,now);classified.set(result.response,result.outcome);
    await ended(result.outcome.kind==='accepted'?'accepted':'failed');return result.response;
   }
   let response;
   try{
    if(destination.kind==='slack'){
     const {response:answer,outcome,messageId}=await sendSlack(env,destination,JSON.parse(intent.body),now);classified.set(answer,outcome);
     await ended(outcome.kind==='accepted'?'accepted':outcome.kind==='uncertain'?'uncertain':'failed',code(outcome.code),
      ...messageId?[s(env.DB,'UPDATE slack_delivery_meta SET message_id=? WHERE project=? AND delivery_id=?',messageId,project,intent.id)]:[]);
     return answer;
    }
    response=await demoEffect(() => env.INTEGRATION_EGRESS!.send(request), () => ({ status: 204, headers: {}, body: '' }));
   }catch(error){await ended('uncertain',...destination.kind==='slack'?[code((error as Error).message==='slack_timeout'?'slack_timeout':'slack_transport_failed')]:[]);throw error}
   await ended(response.status>=200&&response.status<300?'accepted':'failed',code('http_'+response.status+'_signature_sent'));
   return response;
  }},
 });
 const dispatch=service.dispatch.bind(service);
 service.dispatch=async id=>{if((await dispatchStanding(env as Bindings&AlertEnvironment,'alert-webhook',id,now,undefined,door)).owned)return repository.get(id);return dispatch(id);};
 return service;
}
