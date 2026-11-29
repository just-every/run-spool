import { productionMailConfig } from '../../auth/mail-policy.mjs';
import { localDevelopmentEnabled } from '../../auth/local.server.mjs';
import { parseAddress, validateConfig } from '../../modules/mail/src/core/validation.mjs';
import type { AlertEnvironment } from './types';
export type MailAttribution={preparedBy:{label:string};approvers:readonly {name:string}[]};
/** Retain the configured sending mailbox while naming the real agent actor. */
export function agentMailFrom(from:string,attribution?:MailAttribution|null) {
 if(!attribution)return from;
 const label=attribution.preparedBy.label.replace(/[\x00-\x1f\x7f<>"\\\u2028\u2029]/g,' ').trim().slice(0,500);
 if(!label)throw new Error('mail_actor_required');
 return `${label} <${parseAddress(from).email}>`;
}
/** Refuses unless mail can be sent: a provider and sender, valid settings, and local delivery only where it is allowed. */
export function mailConfigured(env:AlertEnvironment) {
 if(!env.MAIL_PROVIDER||!env.MAIL_FROM)throw new Error('mail_unconfigured');
 if(env.MAIL_PROVIDER==='development') {
  if(env.RER_DEMO !== '1' && !localDevelopmentEnabled(env))throw new Error('mail_unconfigured');
 } else validateConfig(productionMailConfig(env));
}
