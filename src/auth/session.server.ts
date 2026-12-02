import { requirePost } from '../modules/operator-auth/http.mjs';
import { completeRosterSignIn, prepareRosterSignIn } from '../domain/members/first-sign-in';
import { normalizeEmail } from '../modules/operator-auth/policy.mjs';
import { invitationPage } from './invitation.server';
import { AuthError, createOperatorAuth, createAuthHandler, securityHeaders } from '../modules/operator-auth/index.mjs';
import { readInput } from '../modules/operator-auth/input.mjs';
import { createDependencies } from '../modules/dependencies/index.mjs';
import { createIdpOwnerClaimHandler } from '../modules/owner-claim/idp.mjs';
import { operatorMail, ownerOnlySignIn, recipientsAllowed, mailSuppressed } from './mail.server.mjs';
import type { Bindings } from './bindings';
import { successorConfirmation } from '../domain/erasure/owner-transfer.ts';
import type { MailSender } from '../modules/operator-auth/index.mjs';
import type { Session } from '../modules/operator-auth/index.mjs';
import type { TeamSession } from '../domain/members/model';
import { budgetedClientIp } from './sign-in-budget.server';
export function authConfig(env: Bindings) {
 return { origin: env.AUTH_ORIGIN, OWNER_EMAIL: env.OWNER_EMAIL, SESSION_SECRET: env.SESSION_SECRET,
  SETUP_TOKEN: env.SETUP_TOKEN, MAIL_FROM: env.MAIL_PROVIDER === 'none' ? undefined : env.MAIL_FROM, local: env.AUTH_LOCAL === 'true', dependencies: true,
  branding: { productName: 'Spool', accentColor: '#1C1C1B', signInPath: '/sign-in' } };
}
export function operatorAuth(env: Bindings, teamInvites = false, mailSender: MailSender | undefined = operatorMail(env)) {
 const native = createOperatorAuth({ db: env.DB, config: authConfig(env),
  rolePolicy: async ({ actor, action, role }) => {
   if (actor.role==='owner' && ['operators:list','sessions:list','sessions:revoke'].includes(action)) return true;
   if (!teamInvites || action!=='operators:invite' || role!=='member') return false;
   return actor.role==='owner' || !!await env.DB.prepare("SELECT 1 FROM spool_members WHERE operator_id=? AND role='admin' AND state='active'").bind(actor.id).first();
  },
  mailSender, clientIp: budgetedClientIp(env),
  hooks: { beforeMagicLink: ownerOnlySignIn(env), afterConfirm: ({operator}) => completeRosterSignIn(env.DB,operator.id) },
 });
 // Admission to the directory issues no credentials. Only a person using
 // ordinary, same-origin email sign-in can start their native authentication.
 const auth={...native,async requestMagicLink(request: Request,input:Parameters<typeof native.requestMagicLink>[1]){
  if(!mailSuppressed(env)&&mailSender&&env.MAIL_FROM&&env.MAIL_PROVIDER!=='none'&&env.MAIL_RECIPIENTS!=='owner'){
   requirePost(request,authConfig(env));
   await prepareRosterSignIn(env.DB,normalizeEmail(input.email));
  }
  return native.requestMagicLink(request,input);
 }};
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
export async function authResponse(request: Request, env: Bindings) {
 const successor = await successorConfirmation(request, env); if (successor) return successor;
 // Spool renders its own form feedback from the structured auth result. Parse
 // native forms with Base's bounded input reader, then use its JSON transport.
 if (new URL(request.url).pathname === '/auth/magic-link' && request.method === 'POST'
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
 const auth = operatorAuth(env, new URL(request.url).pathname==='/auth/confirm');
 // The optional oidc-provider@1 link: well-known document, link keys and callback,
 // app-local approvals, and an IdP owner claim used only inside link redemption
 // (the public /auth/owner-claim route stays the signed managed claim).
 const config = authConfig(env), clientIp = () => request.headers.get('CF-Connecting-IP') ?? '';
 const claimOwner = (token: string) => createIdpOwnerClaimHandler({ db: env.DB, authConfig: config, clientIp, expectedPin: undefined })(new Request(config.origin + '/auth/owner-claim', { method: 'POST', headers: { Host: new URL(config.origin).host, Origin: config.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }));
 const linked = await createDependencies({ db: env.DB, origin: config.origin, name: 'Spool', provider: env.IDENTITY_PROVIDER || undefined, local: config.local, auth, claimOwner }).handle(request);
 return invitationPage(request,env,auth,linked ?? await createAuthHandler(auth)(request));
}
export function ownerWrite(request: Request, env: Bindings) {
 const url = new URL(request.url);
 return url.origin === env.AUTH_ORIGIN && (!request.headers.has('host') || request.headers.get('host') === url.host) &&
  request.headers.get('origin') === env.AUTH_ORIGIN && request.headers.get('sec-fetch-site') !== 'cross-site';
}
