import { configure } from '../modules/operator-auth/config.mjs';
import { AuthError } from '../modules/operator-auth/errors.mjs';
import type { Bindings } from './bindings';
import { authConfig } from './session.server';

// Public sign-in attempts are admitted here, before Base's limiter allocates its
// address and mailbox counters: one installation budget per scope, charged only
// while the caller's address still has budget, so refused traffic adds no rows
// and one address cannot spend the budget for everyone. Counters share
// oa_limits and its window; auth-limits.ts expires earlier windows.
const scopes: Record<string, string> = { '/auth/magic-link': 'magic', '/auth/confirm': 'confirmation', '/auth/owner-signin': 'confirmation' };
export const INSTALLATION_BUDGET = 300;

async function addressKey(secret: string, scope: string, ip: string) {
 const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
 const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('spool-sign-in\0' + scope + '\0' + ip)));
 return `spool:${scope}:ip:` + [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

const count = 'COALESCE((SELECT count FROM oa_limits WHERE key=? AND window=?),0)';
const upsert = (gate: string) => `INSERT INTO oa_limits(key,window,count) SELECT ?,?,1 WHERE ${gate}
 ON CONFLICT(key) DO UPDATE SET window=excluded.window,count=CASE WHEN oa_limits.window=excluded.window THEN oa_limits.count+1 ELSE 1 END
 WHERE (oa_limits.window<>excluded.window OR oa_limits.count<=?) AND ${gate}`;

export function budgetedClientIp(env: Bindings) {
 return async (request: Request) => {
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const scope = request.method === 'POST' ? scopes[new URL(request.url).pathname] : undefined;
  // Base refuses a missing or oversized address itself.
  if (!scope || !ip || ip.length > 128) return ip;
  const config = configure(authConfig(env)), window = Math.floor(Date.now() / (config.limitWindowSeconds * 1000));
  const shared = `spool:${scope}:installation`, own = await addressKey(env.SESSION_SECRET, scope, ip);
  const [, , counts] = await env.DB.batch<{key:string;count:number}>([
   env.DB.prepare(upsert(`${count}<?`)).bind(shared, window, own, window, config.ipLimit, INSTALLATION_BUDGET, own, window, config.ipLimit),
   env.DB.prepare(upsert(`${count}<=?`)).bind(own, window, shared, window, INSTALLATION_BUDGET, config.ipLimit, shared, window, INSTALLATION_BUDGET),
   env.DB.prepare('SELECT key,count FROM oa_limits WHERE window=? AND key IN (?,?)').bind(window, shared, own),
  ]);
  const value = (key: string) => counts.results.find(row => row.key === key)?.count ?? 0;
  if (value(shared) > INSTALLATION_BUDGET || value(own) > config.ipLimit) throw new AuthError('rate_limited', 429);
  return ip;
 };
}
