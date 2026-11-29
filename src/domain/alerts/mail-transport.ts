import { operatorMail } from '../../auth/mail.server.mjs';
import { mailConfigured } from './mail-config';
import type { AlertEnvironment } from './types';
// The provider adapters: the private send invocation and audited senders load this, not the minute run.
/** The configured provider without audit; callers record each attempt themselves. */
export function mailTransport(env:AlertEnvironment) {
 mailConfigured(env);
 const result=operatorMail(env);if(!result)throw new Error('mail_unconfigured');
 return result;
}
