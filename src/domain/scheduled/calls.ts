// Workers Free allows 50 D1 queries per invocation, and a db.batch() counts as
// one query however many statements it holds
// (https://developers.cloudflare.com/d1/platform/limits/). The minute run keeps
// its alert work to `alertCalls`, counting the calls its private loopback
// invocations report back, so a burst of any size leaves the remainder queued
// for the next run.
export const alertCalls = 18;
/** What a minute run may use when it starts another follow-up notice, and the most one notice takes. */
export const runCalls = 48, noticeCalls = 12;
/** Says whether a run has room for this many more calls. What does not fit waits for the next minute. */
export type Room = (calls: number) => boolean;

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
