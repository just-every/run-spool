import { auditLabelFromLookup, auditLabelStatements, subjectBinding } from '../audit/identity';
import { recordAudit } from '../audit/record';
import { mailOutcome } from './mail';
import { mailTransport } from './mail-transport';
import type { AlertEnvironment } from './types';
/** The configured provider with a started and an outcome audit fact around each send. */
export function sender(env:AlertEnvironment) {
 const result=mailTransport(env);
 return {...result,async send(message:Parameters<typeof result.send>[0]) {
  const aliases=await Promise.all([
   auditLabelStatements(env.DB,{kind:'service',authority:'mail'}),
   auditLabelStatements(env.DB,subjectBinding('delivery',message.deliveryId)),
  ]);
  const [,actor,,subject]=await env.DB.batch(aliases.flat());
  const fact={source:'service' as const,actor:{kind:'service' as const,label:auditLabelFromLookup(actor)},
   subject:{kind:'delivery' as const,label:auditLabelFromLookup(subject)},action:'notification.attempt' as const};
  await recordAudit(env.DB,{...fact,outcome:'started'});
  try{const reply=await result.send(message);await recordAudit(env.DB,{...fact,outcome:mailOutcome(reply.status)});return reply}
  catch(error){await recordAudit(env.DB,{...fact,outcome:'uncertain'});throw error}
 }};
}
