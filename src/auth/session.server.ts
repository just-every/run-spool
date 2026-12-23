import { finishProjectAtClaim } from '../domain/first-project-claim.server';
import { rosterEmailSignIn } from '../domain/members/first-sign-in';
import { invitationPage } from './invitation.server';
import { AuthError, createOperatorAuth, createAuthHandler, createOwnerMailProofHandler, securityHeaders } from '../modules/operator-auth/index.mjs';
import { readInput } from '../modules/operator-auth/input.mjs';
import { CALLBACK, createDependencies } from '../modules/dependencies/index.mjs';
import { createIdpOwnerClaimHandler } from '../modules/owner-claim/idp.mjs';
import { operatorMail, ownerOnlySignIn, recipientsAllowed, mailSuppressed } from './mail.server.mjs';
import type { Bindings } from './bindings';
import { successorConfirmation } from '../domain/erasure/owner-transfer.ts';
import type { MailSender } from '../modules/operator-auth/index.mjs';
import type { Session } from '../modules/operator-auth/index.mjs';
import type { TeamSession } from '../domain/members/model';
import { budgetedClientIp } from './sign-in-budget.server';
import { checkpointOwnerMailbox, mailRestoreGenerationSql, proofGenerationSql } from './mail-restore-state.mjs';
import { savedInstallationName } from '../installation-name.ts';
import { businessOpenProof } from '../modules/owner-claim/business-open.mjs';
import { signInTrust } from '../domain/agent-door/trust.ts';
import { doorKey } from '../domain/sentry-import/door-key.ts';
import branding from '../branding.json' with { type: 'json' };
export function authConfig(env: Bindings) {
 return { origin: env.AUTH_ORIGIN, OWNER_EMAIL: env.OWNER_EMAIL, SESSION_SECRET: env.SESSION_SECRET,
  ownerMailRestoreGenerationSql: mailRestoreGenerationSql,
  INSTALLATION_KEY: env.INSTALLATION_KEY, INSTALLATION_KEY_PREVIOUS: env.INSTALLATION_KEY_PREVIOUS,
  SETUP_TOKEN: env.SETUP_TOKEN, MAIL_FROM: env.MAIL_PROVIDER === 'none' ? undefined : env.MAIL_FROM, local: env.AUTH_LOCAL === 'true', dependencies: true,
  branding: { productName: branding.name, accentColor: branding.primaryColor, signInPath: '/sign-in' } };
}
type WaitUntil = (work: Promise<unknown>) => void;
/** The linked Business's signed statement that its owner just opened this installation. Only a linked one has it. */
function businessOpen(env: Bindings) {
 const trust = signInTrust(env);
 if (!trust) return undefined;
 const proof = async () => businessOpenProof({ db: env.DB, trust, doorKey: await doorKey(env) });
 return {
  available: async () => (await proof()).available(),
  verify: async (token: unknown, input: { openId: string; at: number }) => (await proof()).verify(token, input),
 };
}
export function operatorAuth(env: Bindings, teamInvites = false, mailSender: MailSender | undefined = operatorMail(env), waitUntil?: WaitUntil) {
 const auth = createOperatorAuth({ db: env.DB, config: authConfig(env), waitUntil, businessOpenProof: businessOpen(env),
  rolePolicy: async ({ actor, action, role }) => {
   if (actor.role==='owner' && ['operators:list','sessions:list','sessions:revoke'].includes(action)) return true;
   if (!teamInvites || action!=='operators:invite' || role!=='member') return false;
   return actor.role==='owner' || !!await env.DB.prepare("SELECT 1 FROM spool_members WHERE operator_id=? AND role='admin' AND state='active'").bind(actor.id).first();
  },
  mailSender, clientIp: budgetedClientIp(env),
  hooks: { beforeMagicLink: ownerOnlySignIn(env), afterConfirm: async ({ operator }) => {
   if (operator.role === 'owner') await checkpointOwnerMailbox(env.DB);
  }, mailReaches: ({ email }) => recipientsAllowed(env, [email]) },
  deferredEmailSignIn: mailSuppressed(env) || env.MAIL_RECIPIENTS === 'owner' ? undefined : rosterEmailSignIn(env.DB),
 });
 // MAIL_RECIPIENTS=owner mails sign-in links to OWNER_EMAIL alone, so the owner keeps that address: moving it would end
 // their email sign-in without a word on the public form.
 if (env.MAIL_RECIPIENTS !== 'owner' || !auth.changeEmail) return auth;
 const changeEmail = auth.changeEmail;
 return Object.freeze({ ...auth, async changeEmail(request: Request, input: { email: string }) {
  const actor = await auth.getSession(request);
  if (actor?.operator.role === 'owner' && !recipientsAllowed(env, [String(input?.email ?? '')])) throw new AuthError('owner_email_pinned', 409);
  return changeEmail(request, input);
 } });
}
export async function ownerSession(request: Request, env: Bindings, resolver?: (request: Request, env: Bindings, session: Session) => Promise<TeamSession | null>): Promise<TeamSession | null> {
 // An explicitly presented credential chooses that transport's authority;
 // a coincident browser cookie cannot expand its project or purpose.
 if (request.headers.has('authorization')) return null;
 const session = await operatorAuth(env).getSession(request);
 if (!session) return null;
 return session.operator.role === 'owner' ? session : resolver ? resolver(request,env,session) : null;
}
const ownerMailProof = createOwnerMailProofHandler<Bindings>(env => ({
 db: env.DB, mailSender: operatorMail(env), mailProofDeployment: env,
 config: { ...authConfig(env), ownerMailRestoreGenerationSql: proofGenerationSql },
}));
export async function authResponse(request: Request, env: Bindings, waitUntil?: WaitUntil) {
 const path = new URL(request.url).pathname;
 // Spool offers the existing owner link and its own budgeted email flow.
 // Keep the other Base sign-in methods outside the public dispatcher.
 if (path === '/auth/owner-key' || path === '/auth/owner-key/signin' || path === '/auth/owner-magic-link') {
  return Response.json({ error: 'not_found' }, { status: 404, headers: securityHeaders() });
 }
 const proof = await ownerMailProof(request, env);
 if (proof) return proof;
 const successor = await successorConfirmation(request, env); if (successor) return successor;
 // Spool renders its own form feedback from the structured auth result. Parse
 // native forms with Base's bounded input reader, then use its JSON transport.
 if (path === '/auth/magic-link' && request.method === 'POST'
  && request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/x-www-form-urlencoded') {
  try {
   const input = await readInput(request);
   const headers = new Headers(request.headers);
   headers.set('content-type', 'application/json');
   headers.delete('content-length');
   request = new Request(request.url, { method: request.method, headers, body: JSON.stringify(input) });
  } catch (error) {
   if (error instanceof AuthError) return Response.json({ error: error.code }, { status: error.status, headers: securityHeaders() });
   throw error;
  }
 }
 const auth = operatorAuth(env, path === '/auth/confirm', undefined, waitUntil);
 // The optional oidc-provider@1 link: well-known document, link keys and callback,
 // app-local approvals, and an IdP owner claim used only inside link redemption
 // (the public /auth/owner-claim route stays the signed managed claim).
 const config = authConfig(env), clientIp = () => request.headers.get('CF-Connecting-IP') ?? '';
 const claimOwner = (token: string) => {
  const claim = new Request(config.origin + '/auth/owner-claim', { method: 'POST', headers: { Host: new URL(config.origin).host, Origin: config.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  return finishProjectAtClaim(claim,env,() => createIdpOwnerClaimHandler({ db: env.DB, authConfig: config, clientIp, expectedPin: undefined })(claim));
 };
 const dependencies = createDependencies({ db: env.DB, INSTALLATION_KEY: config.INSTALLATION_KEY, INSTALLATION_KEY_PREVIOUS: config.INSTALLATION_KEY_PREVIOUS, origin: config.origin, name: branding.name, provider: env.IDENTITY_PROVIDER || undefined, local: config.local, auth, claimOwner });
 // The callback consumes the provider's link code before it can verify the owner grant.
 const firstLink = request.method === 'POST' && path === CALLBACK && !await auth.accounts.owner();
 const linked = firstLink
  ? await finishProjectAtClaim(request,env,() => dependencies.handle(request))
  : await dependencies.handle(request);
 if (linked) {
  if (firstLink && linked.ok) await checkpointOwnerMailbox(env.DB);
  // Preserve the existing public link status without exposing provider policy.
  if (path === '/auth/dependencies/status' && request.method === 'GET' && linked.ok) {
   const status = await linked.json<{ linked: boolean; needsRelink: boolean; links: { interface: string; issuer: string; linked: boolean }[] }>();
   return Response.json({ ...status, links: status.links.map(link => ({ interface: link.interface, issuer: link.issuer, linked: link.linked })) });
  }
  return linked;
 }
 if (['/auth/confirm', '/auth/owner-signin'].includes(path) && ['GET', 'HEAD'].includes(request.method)) {
  const name = await savedInstallationName(env.DB);
  const presentation = { ...auth.presentation, productName: name };
  const response = await createAuthHandler({ ...auth, presentation })(request);
  const invitation = await invitationPage(request, env, auth, response);
  if (invitation?.headers.get('content-type')?.startsWith('text/html') && invitation.status !== 200 && invitation.body) {
   return new HTMLRewriter().on('title', { element(title) { title.append(` · ${name}`); } }).transform(invitation);
  }
  return invitation;
 }
 return createAuthHandler(auth)(request);
}
export function ownerWrite(request: Request, env: Bindings) {
 const url = new URL(request.url);
 return url.origin === env.AUTH_ORIGIN && (!request.headers.has('host') || request.headers.get('host') === url.host) &&
  request.headers.get('origin') === env.AUTH_ORIGIN && request.headers.get('sec-fetch-site') !== 'cross-site';
}
