import { findDestination, keyBytes } from '../alerts/destinations.server';
import { mailConfigured } from '../alerts/mail-config';
import { resolveTarget } from '../alerts/targets';
import { configSql, type AlertEnvironment } from '../alerts/types';
import { minuteBudget } from '../capture-reserve';
import { fields } from '../members/input';
import { hash, scrub, type Envelope } from '../privacy';
import { policyId } from '../scrubbing/model';
import type { WireObject } from '../sentry/wire';
import { decisionActions, type Decision } from './decisions';
import type { RehearsalStep, Seed } from './rehearsal';

export const caseKinds = ['error', 'check', 'performance', 'unconnected', 'other'] as const;
export type CaseKind = typeof caseKinds[number];
/** One problem the old service recorded. `alerts` is how many times it told someone, when known, and `toldAt` when that was. */
export type OldCase = { ref?: string; title: string; kind: CaseKind; at: number; count: number; events: number; alerts?: number; toldAt?: number[]; sampled?: number; pageless?: boolean; mapped?: boolean; link?: string };
/** A live rule about how often an error happens. Other measures than these two need more than one problem's events. */
export type Frequency = { name: string; metric: string; threshold: number; windowMs: number };
type Timed = { item: number; at: number; raw?: WireObject; event?: string; more?: number; sampleRate?: number; decision?: Decision };
export type History = {
 source: string; from: number; to: number; cases: OldCase[]; events: Timed[]; outside: number; imported: number;
 connected: boolean; rules: number; unreachable: string[]; metricRules: number; receiving: boolean; keyLimits: boolean;
 frequency: Frequency[];
 /** Where each rule sends, in its owner's words. */
 destinations: Record<string, string>;
 /** How far apart two alerts about one moment can be: Spool answers for a window when it ends. */
 reach: number;
 /** Jobs whose check-ins Spool passes on to Uptime, by monitor slug. */
 forwarded: string[];
};

// One request holds this much, and one dry run finishes within its time.
export const limits = { cases: 500, events: 2000, frames: 100, causes: 10, alerts: 100, decisions: 100, times: 1000000 };
const fail = (message: string): never => { throw new Error(message); };
const s = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);

/** A moment: Unix milliseconds, or ISO 8601 with its zone. A local time without one could be a day out. */
function instant(value: unknown, name: string): number {
 if (Number.isSafeInteger(value) && value as number >= 0) return value as number;
 const time = typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
 return Number.isSafeInteger(time) && time >= 0 ? time : fail(`${name} needs a time with its zone, such as 2026-03-01T00:00:00Z or 2026-03-01T00:00:00+10:00`);
}
function text(value: unknown, name: string, limit: number): string {
 return typeof value === 'string' && value.trim() && value.length <= limit ? value : fail(`${name} needs 1 to ${limit} characters`);
}
const optional = (value: unknown, name: string, limit = 200) => value === undefined ? undefined : text(value, name, limit);
const count = (value: unknown, name: string) => Number.isSafeInteger(value) && value as number >= 0 ? value as number : fail(`${name} needs a whole number`);
function link(value: unknown, name: string): string | undefined {
 if (value === undefined) return undefined;
 const url = URL.canParse(text(value, name, 1000)) ? new URL(value as string) : null;
 return url?.protocol === 'https:' && !url.username && !url.password ? scrub(url.href) : fail(`${name} needs an https address`);
}

/** An error's message and stack in the wire's words. */
function thrown(value: any, name: string) {
 const type = optional(value.type, `${name}.type`), message = text(value.message, `${name}.message`, 4000);
 const frames = value.frames ?? [];
 if (!Array.isArray(frames) || frames.length > limits.frames) fail(`${name}.frames takes up to ${limits.frames} frames`);
 // Agents list the throwing line first. The wire puts it last.
 const stack = frames.map((frame: any, index: number) => {
  fields(frame, ['file', 'line', 'column', 'function', 'inApp']);
  const place = `${name}.frames[${index}]`;
  return {
   filename: text(frame.file, `${place}.file`, 1000), lineno: count(frame.line, `${place}.line`), function: optional(frame.function, `${place}.function`),
   ...frame.column === undefined ? {} : { colno: count(frame.column, `${place}.column`) }, ...typeof frame.inApp === 'boolean' ? { in_app: frame.inApp } : {},
  };
 }).reverse();
 return { type, value: message, ...stack.length ? { stacktrace: { frames: stack } } : {} };
}

/** The neutral event as the app's own SDK would have sent it, so capture reads it as it does live. */
async function wireEvent(value: any, name: string, at: number, id: string): Promise<WireObject> {
 const { type, value: message, stacktrace } = thrown(value, name), causes = value.causes ?? [];
 if (!Array.isArray(causes) || causes.length > limits.causes || causes.length && !type) fail(`${name}.causes takes up to ${limits.causes} errors, and the event needs its own type`);
 const chain = causes.map((cause: any, index: number) => { fields(cause, ['type', 'message', 'frames']); return thrown(cause, `${name}.causes[${index}]`); });
 const page = optional(value.page, `${name}.page`, 2000), agent = optional(value.userAgent, `${name}.userAgent`, 1000);
 if (page && !(URL.canParse(page) && /^https?:$/.test(new URL(page).protocol))) fail(`${name}.page needs a web address`);
 const wire = {
  ...page || agent ? { request: { url: page, headers: agent ? { 'User-Agent': agent } : undefined } } : {},
  event_id: (await hash(id)).slice(0, 32), timestamp: at / 1000, level: optional(value.level, `${name}.level`), platform: optional(value.platform, `${name}.platform`),
  release: optional(value.release, `${name}.release`), environment: optional(value.environment, `${name}.environment`),
  ...value.user === undefined ? {} : { user: { id: text(value.user, `${name}.user`, 200) } },
  // The wire puts the first cause first and the error that was caught last.
  ...type ? { exception: { values: [...chain.reverse(), { type, value: message, stacktrace }] } } : { message, stacktrace },
 };
 return JSON.parse(JSON.stringify(wire));
}

/** What someone on the team decided about a problem, and when. */
function decision(value: any, name: string): { at: number; decision: Decision } {
 fields(value, ['at', 'action', 'until', 'count']);
 const at = instant(value.at, `${name}.at`), action = decisionActions.find(known => known === value.action) ?? fail(`${name}.action must be ${decisionActions.join(', ')}`);
 const until = value.until === undefined ? undefined : instant(value.until, `${name}.until`), times = value.count === undefined ? undefined : count(value.count, `${name}.count`);
 if ((action === 'archive_until') !== (until !== undefined) || until !== undefined && until <= at) fail(`${name}.until is the later time that ends archive_until`);
 if (['archive_until_count', 'archive_until_users'].includes(action) !== (times !== undefined) || times === 0) fail(`${name}.count is the number that ends archive_until_count or archive_until_users`);
 return { at, decision: { action, until, count: times } };
}

type Turn = { at: number; more: number; turn: number };
/** Each time a repeated event happened, spread evenly from its first to its last. Live admission refuses
 * every further repeat in a minute that is over its budget, so the last one replayed there speaks for them. */
function repeats(value: any, name: string, first: number): Turn[] {
 const times = value.times === undefined ? 1 : count(value.times, `${name}.times`), last = value.until === undefined ? first : instant(value.until, `${name}.until`);
 if (times < 1 || times > limits.times) fail(`${name}.times needs 1 to ${limits.times}`);
 if (last < first) fail(`${name}.until is before ${name}.at`);
 const turns: Turn[] = [];
 for (let turn = 0, minute = -1, held = 0; turn < times; turn++) {
  const at = times === 1 ? first : Math.floor(first + (last - first) * turn / (times - 1)), now = Math.floor(at / 60000);
  if (now !== minute) { minute = now; held = 0; }
  if (++held > minuteBudget + 1) turns.at(-1)!.more++; else turns.push({ at, more: 0, turn });
  if (turns.length > limits.events) fail(`${name} repeats too often to replay. One dry run takes up to ${limits.events} events. Choose a shorter period`);
 }
 return turns;
}

type RuleAddress = Omit<Frequency, 'windowMs'> & { id: string; channel: string; destination: string; window_ms: number; spike: number };
/** Where live delivery could send this rule's alerts today, or null. What throws here blocks the alert there. */
async function reaches(env: AlertEnvironment, project: string, rule: RuleAddress): Promise<string | null> {
 try {
  const destination = await findDestination(env, project, rule.destination, rule.channel);
  keyBytes(env.ALERT_DESTINATION_HASH_KEY);
  if (rule.channel === 'mail') mailConfigured(env); else if (!env.INTEGRATION_EGRESS) return null;
  if (destination.kind === 'target' && !(await resolveTarget(env, project, destination)).length) return null;
  return `${scrub(destination.label)} (${destination.kind === 'slack' ? 'Slack' : rule.channel})`;
 } catch { return null; }
}

/** What the old service recorded in the period: issues its import left here, and cases the caller gives. */
export async function readHistory(env: AlertEnvironment, project: string, input: any): Promise<History> {
 const db = env.DB;
 fields(input, ['from', 'to', 'source', 'cases']);
 const from = instant(input.from, 'from'), to = instant(input.to, 'to');
 if (from >= to) fail('from must be before to');
 const source = scrub(optional(input.source, 'source', 60)?.trim() ?? 'Your old service');
 const given = input.cases ?? [];
 if (!Array.isArray(given) || given.length > limits.cases) fail(`cases takes up to ${limits.cases}. Choose a shorter period`);

 const [held, status, enabled, routes] = await db.batch([
  s(db, `SELECT i.id,i.title,i.first_seen,json_extract(m.source,'$.shortId') short_id,
    CASE WHEN i.first_seen>=?2 AND i.last_seen<?3 THEN CAST(json_extract(m.source,'$.count') AS INTEGER) END recorded,
    (SELECT COUNT(*) FROM events e WHERE e.project=i.project AND e.issue=i.id AND e.historical=1 AND e.received>=?2 AND e.received<?3) events,
    (SELECT MIN(e.received) FROM events e WHERE e.project=i.project AND e.issue=i.id AND e.historical=1 AND e.received>=?2 AND e.received<?3) at
   FROM sentry_import_targets m JOIN issues i ON i.id=m.id WHERE m.kind='issue' AND i.project=?1 AND i.first_seen<?3 AND i.last_seen>=?2 ORDER BY i.id LIMIT ?4`, project, from, to, limits.cases + 1),
  s(db, `SELECT EXISTS(SELECT 1 FROM credentials WHERE project=?1 AND kind='ingest' AND revoked IS NULL) connected,
    (SELECT COUNT(*) FROM alert_rules r WHERE r.project=?1 AND r.enabled=1 AND EXISTS(SELECT 1 FROM json_each(r.kinds) WHERE value='metric')) metric_rules,
    EXISTS(SELECT 1 FROM key_rate_limits l JOIN credentials k ON k.hash=l.key_hash WHERE l.project=?1 AND l.event_limit IS NOT NULL AND k.revoked IS NULL) key_limits,
    EXISTS(SELECT 1 FROM events WHERE project=?1 AND historical=0 AND received>=?2 AND received<?3) receiving`, project, from, to),
  s(db, `SELECT r.id,r.name,r.channel,r.destination,r.window_ms,r.threshold,json_extract(${configSql},'$.metric') metric,EXISTS(SELECT 1 FROM json_each(r.kinds) WHERE value='spike') spike
   FROM alert_rules r WHERE r.project=? AND r.enabled=1`, project),
  s(db, 'SELECT slug FROM checkin_routes WHERE project=? AND enabled=1', project),
 ]);
 const imported = held.results as { id: string; title: string; first_seen: number; short_id: string | null; recorded: number | null; events: number; at: number | null }[];
 const cases: OldCase[] = [], events: Timed[] = [], names = new Set<string>(), matched = new Set<string>(), own = new Map<string, number>();
 let outside = 0;
 for (const [index, row] of given.entries()) {
  const name = `cases[${index}]`;
  fields(row, ['id', 'title', 'kind', 'at', 'count', 'alerts', 'alertTimes', 'url', 'events', 'decisions']);
  const id = text(row.id, `${name}.id`, 200), kind = row.kind ?? 'error';
  if (names.has(id)) fail(`${name}.id repeats ${id}`);
  names.add(id);
  if (!caseKinds.includes(kind)) fail(`${name}.kind must be ${caseKinds.join(', ')}`);
  if (row.events !== undefined && !Array.isArray(row.events)) fail(`${name}.events needs a list`);
  if (kind !== 'error' && row.events?.length) fail(`${name}.events are for errors only`);
  if (row.alertTimes !== undefined && (!Array.isArray(row.alertTimes) || row.alertTimes.length > limits.alerts || row.alerts !== undefined && row.alerts !== row.alertTimes.length)) fail(`${name}.alertTimes needs up to ${limits.alerts} times, as many as alerts says`);
  const toldAt: number[] | undefined = row.alertTimes?.map((time: unknown, position: number) => instant(time, `${name}.alertTimes[${position}]`)).filter((time: number) => time >= from && time < to).sort((a: number, b: number) => a - b);
  const stated = row.at === undefined ? undefined : instant(row.at, `${name}.at`);
  const kept = imported.find(issue => issue.id === id || issue.short_id?.toUpperCase() === id.toUpperCase());
  const sent: Timed[] = [];
  let sampled: number | undefined;
  for (const [position, event] of (row.events ?? []).entries()) {
   const place = `${name}.events[${position}]`;
   fields(event, ['id', 'at', 'times', 'until', 'people', 'sampleRate', 'type', 'message', 'frames', 'causes', 'platform', 'level', 'release', 'environment', 'user', 'page', 'userAgent']);
   const time = instant(event.at, `${place}.at`), people = event.people === undefined ? 0 : count(event.people, `${place}.people`), sampleRate = event.sampleRate;
   if (sampleRate !== undefined && !(typeof sampleRate === 'number' && sampleRate > 0 && sampleRate <= 1)) fail(`${place}.sampleRate needs a share above 0 and up to 1`);
   const own = optional(event.id, `${place}.id`);
   if (own && event.times !== undefined) fail(`${place}.id is one event's own id, so it cannot go with times`);
   if (sampleRate < 1) sampled = Math.min(sampled ?? 1, sampleRate);
   for (const { at, more, turn } of repeats(event, place, time)) {
    if (at < from || at >= to) { outside += 1 + more; continue; }
    const raw = await wireEvent(event, place, at, JSON.stringify(own ? [project, own] : [project, id, position, ...turn ? [turn] : []]));
    // Only how many people there were matters, so they are numbered.
    sent.push({ item: cases.length, at, more, sampleRate, raw: people ? { ...raw, user: { id: `${place} person ${turn % people}` } } : raw });
   }
  }
  const browser = (row.events ?? []).filter((event: any) => event.page && (event.platform ?? 'javascript') === 'javascript' || event.platform === 'javascript');
  const pageless = browser.some((event: any) => !event.page);
  // Names a build tool restores. The browser itself sends the built file's.
  const mapped = browser.some((event: any) => event.frames?.some((frame: any) => /^webpack|\.(?:tsx?|jsx|vue|svelte)$/i.test(frame.file)));
  if (row.decisions !== undefined && (!Array.isArray(row.decisions) || row.decisions.length > limits.decisions)) fail(`${name}.decisions takes up to ${limits.decisions}`);
  if (kind !== 'error' && row.decisions?.length) fail(`${name}.decisions are for errors only`);
  const decided: Timed[] = (row.decisions ?? []).map((value: unknown, position: number) => ({ item: cases.length, ...decision(value, `${name}.decisions[${position}]`) })).filter((step: Timed) => step.at < to);
  if (kept) matched.add(kept.id);
  if (stated === undefined && !kept && !row.events?.length) fail(`${name} needs at, or events`);
  // Events sent for an imported issue stand in for the ones its import kept.
  const importedHere = row.events?.length ? undefined : kept;
  const at = stated !== undefined && stated >= from && stated < to ? stated
   : sent.length ? Math.min(...sent.map(event => event.at)) : importedHere && (importedHere.at ?? Math.max(importedHere.first_seen, from));
  if (at === undefined) { if (!row.events?.length) outside++; continue; }
  if (importedHere) own.set(importedHere.id, cases.length);
  const total = importedHere?.events ?? sent.reduce((sum, { more = 0 }) => sum + 1 + more, 0);
  events.push(...sent, ...total ? decided : []);
  cases.push({ ref: scrub(id) === id ? id : undefined, title: scrub(text(row.title ?? kept?.title, `${name}.title`, 1000)), kind, at, events: total,
   count: row.count === undefined ? Math.max(total, importedHere?.recorded ?? 0) : count(row.count, `${name}.count`), sampled, pageless, mapped, alerts: toldAt ? toldAt.length : row.alerts === undefined ? undefined : count(row.alerts, `${name}.alerts`), toldAt, link: link(row.url, `${name}.url`) });
 }
 for (const issue of imported) if (!matched.has(issue.id)) {
  own.set(issue.id, cases.length);
  cases.push({ ref: issue.short_id ?? undefined, title: scrub(issue.title), kind: 'error', at: issue.at ?? Math.max(issue.first_seen, from), count: Math.max(issue.events, issue.recorded ?? 0), events: issue.events });
 }
 if (cases.length > limits.cases) fail(`This period holds more than ${limits.cases} problems. Choose a shorter period`);
 const total = events.length + [...own.keys()].reduce((sum, id) => sum + (imported.find(issue => issue.id === id)?.events ?? 0), 0);
 if (total > limits.events) fail(`This period holds ${total} events, and one dry run takes up to ${limits.events}. Choose a shorter period`);
 if (own.size) {
  const rows = (await s(db, 'SELECT id,issue,received FROM events WHERE project=? AND historical=1 AND received>=? AND received<? AND issue IN (SELECT value FROM json_each(?))',
   project, from, to, JSON.stringify([...own.keys()])).all<{ id: string; issue: string; received: number }>()).results;
  for (const row of rows) events.push({ item: own.get(row.issue)!, at: row.received, event: row.id });
 }
 events.sort((a, b) => a.at - b.at || Number(!a.decision) - Number(!b.decision));
 const state = status.results[0] as { connected: number; metric_rules: number; receiving: number; key_limits: number };
 const rules = enabled.results as RuleAddress[], able = await Promise.all(rules.map(rule => reaches(env, project, rule)));
 return { source, from, to, cases, events, outside, imported: own.size, connected: !!state.connected, rules: rules.length, unreachable: rules.filter((_, index) => !able[index]).map(rule => rule.id), metricRules: state.metric_rules, receiving: !!state.receiving,
  keyLimits: !!state.key_limits, frequency: rules.filter((rule, index) => rule.spike && able[index]).map(({ name, metric, threshold, window_ms }) => ({ name: scrub(name), metric, threshold, windowMs: window_ms })),
  destinations: Object.fromEntries(rules.flatMap((rule, index) => able[index] ? [[rule.id, able[index]!]] : [])), reach: Math.max(300000, ...rules.map(rule => rule.window_ms)),
  forwarded: env.INTEGRATION_EGRESS ? (routes.results as { slug: string }[]).map(row => row.slug.toLowerCase()) : [] };
}

/** Events and decisions in the order they happened, in portions small enough for one call. */
export async function* portions(db: D1Database, project: string, events: Timed[]): AsyncGenerator<RehearsalStep[]> {
 for (let start = 0; start < events.length; start += 50) {
  const part = events.slice(start, start + 50), ids = part.flatMap(({ event }) => event ?? []);
  const stored = new Map(ids.length ? (await s(db, 'SELECT id,payload FROM events WHERE project=? AND id IN (SELECT value FROM json_each(?))', project, JSON.stringify(ids))
   .all<{ id: string; payload: string }>()).results.map(row => [row.id, row.payload]) : []);
  yield part.flatMap(({ item, at, raw, event, more, sampleRate, decision }): RehearsalStep[] => {
   if (decision) return [{ item, at, decision }];
   if (raw) return [{ item, at, raw, more, sampleRate }];
   const payload = stored.get(event!);
   return payload ? [{ item, at, stored: JSON.parse(payload) as Envelope }] : [];
  });
 }
}

// What decides how the project groups, filters and alerts. Keys, destinations'
// secrets, people, snoozes and evidence stay behind.
const settings = ['alert_rule_configs', 'alert_cursors', 'grouping_policies', 'inbound_filter_policies', 'identity_policies', 'suppression_policies',
 'browser_origins', 'release_policies', 'recurrence_policies', 'releases', 'release_metadata', 'release_builds', 'short_id_prefixes'];
export async function readSeed(db: D1Database, project: string, unreachable: string[]): Promise<Seed> {
 const [schema, projects, scrubbing, rules, quiet, ...rows] = await db.batch([
  db.prepare(`SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND tbl_name NOT GLOB '_cf_*'
   AND tbl_name NOT GLOB 'rer_portability_snap_*' AND tbl_name NOT GLOB 'rer_portability_stage_*' ORDER BY rowid`),
  s(db, 'SELECT * FROM projects WHERE id=?', project),
  s(db, 'SELECT * FROM scrubbing_policies WHERE id IN (?,?)', policyId(null), policyId(project)),
  s(db, 'SELECT * FROM alert_rules WHERE project=?', project),
  s(db, 'SELECT * FROM alert_digest_settings WHERE project=?', project),
  ...settings.map(table => s(db, `SELECT * FROM ${table} WHERE project=?`, project)),
 ]);
 const seeded = (table: string, { results }: Pick<D1Result, 'results'>) => ({ table, rows: results as Seed['rows'][number]['rows'] });
 // A rule with nowhere to send tells nobody, so it is off in the copy.
 const reaching = (rules.results as { id: string }[]).map(rule => unreachable.includes(rule.id) ? { ...rule, enabled: 0 } : rule);
 return { schema: schema.results as Seed['schema'], rows: [seeded('projects', projects), seeded('scrubbing_policies', scrubbing), seeded('alert_rules', { results: reaching }), seeded('alert_digest_settings', quiet), ...settings.map((table, index) => seeded(table, rows[index]))] };
}
