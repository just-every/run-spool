import { createMailSender, createOwnerRelaySender, MailValidationError } from '../modules/mail/index.mjs'
import { validateConfig, parseAddress } from '../modules/mail/src/core/validation.mjs'
import { mailSuppressed, productionMailConfig, recipientsAllowed } from './mail-policy.mjs'

export { mailSuppressed, productionMailConfig, recipientsAllowed }

// MAIL_RECIPIENTS=owner: only the owner, at OWNER_EMAIL, is mailed a sign-in link. Any other address, a member's included,
// gets the same accepted answer a stranger gets and no mail, so the sign-in form reveals no account.
export function ownerOnlySignIn(env) {
  if (env.MAIL_RECIPIENTS !== 'owner' || mailSuppressed(env)) return undefined
  return ({ email, operator }) => operator?.role === 'owner' && recipientsAllowed(env, [email])
}

// Construct only on a send: first-owner setup never depends on mail credentials.
export function operatorMail(env) {
  if (mailSuppressed(env)) {
    return createMailSender({ provider: 'development', mode: 'development' })
  }
  if (!env.MAIL_PROVIDER || env.MAIL_PROVIDER === 'development' || env.MAIL_PROVIDER === 'none') return undefined
  if (env.MAIL_PROVIDER === 'rer' && env.MAIL_RECIPIENTS === 'owner') {
    return createOwnerRelaySender({
      ownerEmail: env.OWNER_EMAIL,
      relayUrl: env.MAIL_RELAY_URL,
      apiKey: env.MAIL_API_KEY,
    })
  }

  return {
    async send(message) {
      if (!recipientsAllowed(env, [...(message.to ?? []), ...(message.cc ?? []), ...(message.bcc ?? [])])) throw new MailValidationError('recipient_not_owner')
      return createMailSender(productionMailConfig(env)).send(message)
    },
  }
}

// Whether mail from this installation reaches the people on the team. Where it does not, the owner sets a teammate's sign-in address.
export function teamMail(env) {
  return !mailSuppressed(env) && env.MAIL_RECIPIENTS !== 'owner' && Boolean(operatorMail(env) && env.MAIL_FROM)
}

// Native operations use the same provider validation as the runtime. Off is a
// deliberate selection and cannot conceal inputs that would still send mail.
export function validateMailConfiguration(env) {
  if (env.MAIL_PROVIDER === 'none') {
    const sending = ['MAIL_API_KEY', 'SENDGRID_API_KEY', 'RESEND_API_KEY', 'MAIL_PROVIDER_API_KEY', 'MAIL_ACCOUNT_ID', 'MAIL_RELAY_URL'];
    if (sending.some(name => typeof env[name] === 'string' && env[name].trim())) throw new Error('mail_off_conflict')
    return
  }
  if (mailSuppressed(env)) return
  if (env.MAIL_RECIPIENTS !== undefined && !['', 'any', 'owner'].includes(env.MAIL_RECIPIENTS)) throw new Error('mail_recipients_invalid')
  validateConfig(productionMailConfig(env))
  parseAddress(env.MAIL_FROM)
}
