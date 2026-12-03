import type { Bindings } from '../auth/bindings';
import { localDevelopmentEnabled } from '../auth/local.server.mjs';
import { AuthError } from '../modules/operator-auth/index.mjs';
import { isLocalCli } from '../modules/operator-auth/local-cli.mjs';
import { applyProjectAnswers, configuredProject } from './first-project.server';

function failure(error: unknown, fallback: string, status: number) {
 return Response.json({error:error instanceof AuthError ? error.code : fallback}, {
  status:error instanceof AuthError ? error.status : status, headers:{'cache-control':'no-store'},
 });
}

// Validate installation-owned inputs before any native admission spends its
// one-use proof. The verified response decides whether to apply those inputs.
export async function finishProjectAtClaim(request: Request, env: Bindings, claim: () => Promise<Response | null>) {
 let answers;
 try { answers = request.method === 'POST' ? configuredProject(env) : null; }
 catch (error) { return failure(error,'invalid_first_project_answers',400); }
 const response = await claim();
 if (!response) throw new Error('Missing owner claim handler');
 if (!answers) return response;
 const path = new URL(request.url).pathname;
 const local = localDevelopmentEnabled(env);
 // Native setup-complete requires the local CLI proof and an established
 // owner. rer calls it when a linked provider handled the owner grant.
 const completed = path === '/auth/setup-complete' && local && response.ok;
 const resumed = path === '/auth/bootstrap' && response.status === 409 && local
  && (await response.clone().json<{error?:string}>()).error === 'already_initialized'
  && request.headers.get('Origin') === env.AUTH_ORIGIN && new URL(request.url).origin === env.AUTH_ORIGIN
  && await isLocalCli(request,{local,SESSION_SECRET:env.SESSION_SECRET});
 if (response.status === 303 || completed || resumed) {
  try { await applyProjectAnswers(env,answers); }
  catch (error) { return failure(error,'project_setup_failed',503); }
 }
 return response;
}
