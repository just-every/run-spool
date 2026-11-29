import { operatorMail, productionMailConfig } from '../../auth/mail.server.mjs';
import { localDevelopmentEnabled } from '../../auth/local.server.mjs';
import { parseAddress, validateConfig } from '../../modules/mail/src/core/validation.mjs';
import type { AlertEnvironment } from './types';
// Only the provider edge: the private send invocation loads this and nothing of the alert or audit graph.
export type MailAttribution={preparedBy:{label:string};approvers:readonly {name:string}[]};
/** Retain the configured sending mailbox while naming the real agent actor. */
export function agentMailFrom(from:string,attribution?:MailAttribution|null) {
 if(!attribution)return from;
 const label=attribution.preparedBy.label.replace(/[\x00-\x1f\x7f<>"\\\u2028\u2029]/g,' ').trim().slice(0,500);
 if(!label)throw new Error('mail_actor_required');
 return `${label} <${parseAddress(from).email}>`;
}
/** The configured provider without audit; callers record each attempt themselves. */
export function mailTransport(env:AlertEnvironment) {
 if(!env.MAIL_PROVIDER||!env.MAIL_FROM)throw new Error('mail_unconfigured');
 if(env.MAIL_PROVIDER==='development') {
  if(env.RER_DEMO !== '1' && !localDevelopmentEnabled(env))throw new Error('mail_unconfigured');
 } else validateConfig(productionMailConfig(env));
 const result=operatorMail(env);if(!result)throw new Error('mail_unconfigured');
 return result;
}
