// Workers Free allows 50 D1 queries per invocation, and a db.batch() counts as
// one query however many statements it holds
// (https://developers.cloudflare.com/d1/platform/limits/). The minute run keeps
// its alert work to `alertCalls`, counting the calls its private loopback
// invocations report back, so a burst of any size leaves the remainder queued
// for the next run.
export const alertCalls = 18;
/** What all stages of a minute run may use together, and the most one follow-up notice takes. */
export const runCalls = 48, noticeCalls = 12;
/** Says whether a run has room for this many more calls. What does not fit waits for the next minute. */
export type Room = (calls: number) => boolean;

/** The kinds of work that share a run, each with the calls its first piece needs. */
export const firstPiece = {
 deployments: 9, webhooks: 28, oncall: 19, retention: 28, suppression: 3, followUp: 9, capacity: 8, digests: 6, scheduledMail: 9, sendNotices: 14,
};
export type Work = keyof typeof firstPiece;
/**
 * Shares one run between them. Work that found no room for its first piece is named in `waiting`, longest first,
 * by the next run, which keeps that room free until the work has had it. So no kind waits behind another for good.
 */
export function shareRun(used: () => number, waiting: Work[]) {
 const served = new Set<Work>(), refused = new Set<Work>(), next = waiting[0];
 const fits = (calls: number, work?: Work) =>
  used() + calls + (next && next !== work && !served.has(next) ? firstPiece[next] : 0) <= runCalls;
 return {
  /** Room beside everything, for work on the way to `work` when that is named. */
  room: (work?: Work): Room => calls => fits(calls, work),
  /** Room for what must not wait, whoever else does. */
  last: ((calls) => used() + calls <= runCalls) as Room,
  /** `beside` is what the work leaves to a later stage, except for the first piece in a run that kept room for it. */
  for: (work: Work, beside = 0): Room => calls => {
   const ok = fits(calls + (next === work && !served.has(work) ? 0 : beside), work);
   if (ok) served.add(work); else refused.add(work);
   return ok;
  },
  /** The work that is still without its first piece. */
  unserved: () => [...refused].filter(work => !served.has(work)),
 };
}
export type RunShare = ReturnType<typeof shareRun>;
/** The work gate that says when every digest due by then was last queued. */
export const digestGate = 'digests';
const turn = 'turn:';
/** The waiting work of earlier runs, as the minute probe reads it. */
export const waitingWork = `(SELECT json_group_array(substr(name,${turn.length + 1})) FROM (SELECT name FROM spool_work_gates WHERE name GLOB '${turn}*' ORDER BY run_at,name))`;
/** Records who waits now, with one call and only when that changed. */
export async function recordWaiting(db: D1Database, before: string[], now: Work[], time: number) {
 const gone = before.filter(work => !now.includes(work as Work)), added = now.filter(work => !before.includes(work));
 if (gone.length || added.length) await db.batch([
  ...gone.map(work => db.prepare('DELETE FROM spool_work_gates WHERE name=?').bind(turn + work)),
  ...added.map(work => db.prepare('INSERT INTO spool_work_gates(name,pending,done,run_at) VALUES(?,0,0,?) ON CONFLICT(name) DO NOTHING').bind(turn + work, time)),
 ]);
}

export type CallMeter = {db: D1Database; used(): number};

/** Counts every D1 round trip made through `db`: each statement run and each batch. */
export function meterCalls(db: D1Database): CallMeter {
 let calls = 0;
 const inner = new WeakMap<object, D1PreparedStatement>();
 const statement = (target: D1PreparedStatement): D1PreparedStatement => {
  const outer = new Proxy(target, {get(object, key) {
   if (key === 'bind') return (...values: unknown[]) => statement(object.bind(...values));
   if (key === 'first' || key === 'all' || key === 'run' || key === 'raw') return (...args: unknown[]) => {
    calls++;
    return (object[key] as (...args: unknown[]) => unknown)(...args);
   };
   const value = Reflect.get(object, key, object);
   return typeof value === 'function' ? value.bind(object) : value;
  }});
  inner.set(outer, target);
  return outer;
 };
 const metered = new Proxy(db, {get(target, key) {
  if (key === 'prepare') return (sql: string) => statement(target.prepare(sql));
  if (key === 'batch') return (list: D1PreparedStatement[]) => {
   calls++;
   return target.batch(list.map(item => inner.get(item) ?? item));
  };
  if (key === 'exec') return (sql: string) => { calls++; return target.exec(sql); };
  const value = Reflect.get(target, key, target);
  return typeof value === 'function' ? value.bind(target) : value;
 }});
 return {db: metered, used: () => calls};
}
