import { localDevelopmentEnabled } from './local.server.mjs'

// The mail settings and recipient policy without the provider adapters, for code that only checks them.
export function productionMailConfig(env) {
  return {
    provider: env.MAIL_PROVIDER,
    mode: 'production',
    apiKey: env.MAIL_API_KEY,
    ...(env.MAIL_PROVIDER === 'rer' ? { relayUrl: env.MAIL_RELAY_URL } : {}),
    ...(env.MAIL_PROVIDER === 'cloudflare' ? { accountId: env.MAIL_ACCOUNT_ID } : {}),
  }
}

// MAIL_RECIPIENTS=owner: every message this installation sends goes to OWNER_EMAIL alone. Any other recipient is refused before
// a provider is called, so invitations, team and digest mail and other alert destinations can never reach anyone else.
const mailbox = value => {
  const text = String(value).trim(), open = text.lastIndexOf('<')
  return (text.endsWith('>') && open >= 0 ? text.slice(open + 1, -1) : text).trim().toLowerCase()
}
export function recipientsAllowed(env, recipients) {
  if (env.MAIL_RECIPIENTS !== 'owner') return true
  const owner = env.OWNER_EMAIL ? mailbox(env.OWNER_EMAIL) : ''
  return Boolean(owner) && recipients.length > 0 && recipients.every(value => mailbox(value) === owner)
}

export function mailSuppressed(env) {
  return env.RER_DEMO === '1' || localDevelopmentEnabled(env)
}

