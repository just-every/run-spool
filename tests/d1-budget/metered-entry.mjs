// The real local Worker entry (the deployed Worker plus local sign-in) with its D1 binding metered:
// every statement adds D1's own meta.rows_read, and every statement run or batch is one D1 call.
// GET /__d1_meter answers the reads and calls since the last reset. `limit` then refuses the calls past it, as D1 does.
// With NIGHT_MAIL set, scheduled mail goes through the real Resend sender: only its network edge is here. It keeps
// what was offered and answers with `answer`, an HTTP status or `down`.
import app, { SpoolAlertWork as AlertWork } from '../../src/server.dev.ts';

let rows = 0, unmetered = 0, calls = 0, limit = Infinity, answer = '200', offered = [];
const allow = () => { if (calls >= limit) throw new Error('D1_ERROR: Too many API requests by single worker invocation.'); };
const count = meta => { calls++; if (Number.isSafeInteger(meta?.rows_read)) rows += meta.rows_read; else unmetered++; };
const native = new WeakMap();
function statement(inner) {
 const outer = new Proxy(inner, { get(target, key) {
  if (key === 'bind') return (...values) => statement(target.bind(...values));
  if (key === 'all' || key === 'run') return async () => { allow(); const result = await target[key](); count(result.meta); return result; };
  if (key === 'first') return async column => { allow(); const result = await target.all(); count(result.meta); const row = result.results[0] ?? null; return column === undefined ? row : row?.[column] ?? null; };
  if (key === 'raw') return async options => { allow(); const result = await target.all(); count(result.meta); return target.raw(options); };
  const value = Reflect.get(target, key, target);
  return typeof value === 'function' ? value.bind(target) : value;
 } });
 native.set(outer, inner);
 return outer;
}
const metered = db => new Proxy(db, { get(target, key) {
 if (key === 'prepare') return sql => statement(target.prepare(sql));
 if (key === 'batch') return async list => { allow(); const results = await target.batch(list.map(item => native.get(item) ?? item)); results.forEach(result => count(result.meta)); calls -= results.length - 1; return results; };
 const value = Reflect.get(target, key, target);
 return typeof value === 'function' ? value.bind(target) : value;
} });
const network = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
 const request = new Request(input, init);
 if (request.url !== 'https://api.resend.com/emails') return network(input, init);
 const { to, subject, text } = await request.json(), key = request.headers.get('idempotency-key');
 offered.push({ key, to, subject, text, answer });
 if (answer === 'down') throw new Error('network down');
 return answer === '200' ? Response.json({ id: key }) : Response.json({ name: 'refused', message: 'refused' }, { status: Number(answer) });
};
const scheduledEnv = env => ({ ...env, DB: metered(env.DB), ...env.NIGHT_MAIL ? { MAIL_PROVIDER: 'resend', MAIL_API_KEY: 'synthetic-key',
 MAIL_FROM: 'spool@spool.example.com', AUTH_LOCAL: 'false', AUTH_ORIGIN: 'https://spool.example.com' } : {} });

export class SpoolAlertWork extends AlertWork {
 constructor(ctx, env) { super(ctx, scheduledEnv(env)); }
}

export default {
 async scheduled(event, env, context) { return app.scheduled(event, scheduledEnv(env), context); },
 async fetch(request, env, context) {
  const url = new URL(request.url), set = url.searchParams;
  if (url.pathname === '/__d1_meter') {
   const report = { rows, unmetered, calls, offered };
   if (set.has('reset')) { rows = unmetered = calls = 0; offered = []; }
   if (set.has('limit')) limit = Number(set.get('limit')) || Infinity;
   if (set.has('answer')) answer = set.get('answer');
   return Response.json(report);
  }
  return app.fetch(request, { ...env, DB: metered(env.DB) }, context);
 },
};
