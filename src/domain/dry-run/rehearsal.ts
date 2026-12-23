import { Context } from 'hono';
import { admitEvent, type IngestScope } from '../admission';
import { holdAlerts, releaseQuietHours } from '../alerts/snoozes';
import { quietRelease } from '../alerts/types';
import { evaluateSpikes } from '../alerts/spikes';
import { randomAuditLabel } from '../audit/identity';
import { runAuditScope } from '../audit/context';
import { ingestOrigin } from '../origins';
import { canonical, hash, normalize, type Envelope } from '../privacy';
import { prepareScrubbing } from '../scrubbing/model';
import type { SentryStack } from '../sentry/evidence-types';
import { sentryGroupingInfo } from '../sentry/grouping';
import { prepareException } from '../sentry/routes';
import { SentryWireError, type WireObject } from '../sentry/wire';
import { browserError } from '../scrubbing/browser';
import { decide, endArchives, type Decided, type Decision } from './decisions';
import { joinSplit, type Joinings } from './joining';
import { scratchDatabase } from './scratch';

export type Rehearsal = { project: string; origin: string; from: number; to: number };
/** `raw` is what the app would have sent; `stored` is an event an import already keeps.
 * `more` counts repeats in the same minute that meet the same answer. */
export type RehearsalEvent = { item: number; at: number; more?: number; sampleRate?: number } & ({ raw: WireObject; stored?: undefined } | { stored: Envelope; raw?: undefined });
export type RehearsalStep = RehearsalEvent | { item: number; at: number; decision: Decision };
export type Seed = {
 schema: { type: string; name: string; sql: string }[];
 rows: { table: string; rows: Record<string, SqlStorageValue>[] }[];
};
/** `place` is what the event groups by without its line numbers, and `column` where on its line it was thrown. */
export type Outcome = {
 item: number; at: number; times: number; event: string | null; outcome: string; reason: string | null; issue: string | null;
 environment: string | null; level: string | null; place: string | null; column: number | null; framed: number;
};
/** `at` is when the alert was raised. `held` is when quiet hours ended, for one they held until then. */
export type RehearsedAlert = { issue: string; kind: string; at: number; event: string | null; start: number | null; held: number | null; rules: string[] };
/** `reopened` is each archive that ended by itself, and `unrouted` each alert no rule passed on. */
export type Rehearsed = { outcomes: Outcome[]; alerts: RehearsedAlert[]; unrouted: { kind: string; at: number; event: string | null }[]; decisions: Decided[]; reopened: { issue: string; at: number }[]; joinings: Joinings | null };

// The scratch copy admits one invented key, which no real app has.
const key = 'dry-run';

/** An empty copy of the installation's schema with one project's settings in it. */
export function openRehearsal(storage: DurableObjectStorage, run: Rehearsal, seed: Seed) {
 const { sql } = storage;
 storage.transactionSync(() => {
  sql.exec('PRAGMA defer_foreign_keys=ON');
  const create = (types: string[]) => { for (const object of seed.schema) if (types.includes(object.type)) sql.exec(object.sql); };
  create(['table']);
  for (const { table, rows } of seed.rows) for (const row of rows) {
   const columns = Object.keys(row);
   sql.exec(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`, ...Object.values(row));
  }
  sql.exec("INSERT INTO credentials(hash,project,kind,created) VALUES(?,?,'ingest',?)", key, run.project, run.from);
  // Today's rules, as if they had been on when the period began.
  sql.exec('UPDATE alert_rules SET created=?', run.from);
  sql.exec('UPDATE alert_cursors SET next_start=(SELECT CAST(?/r.window_ms AS INTEGER)*r.window_ms FROM alert_rules r WHERE r.id=rule_id)', run.from);
  sql.exec('CREATE TABLE dry_run_outcomes(item INTEGER,at INTEGER,times INTEGER,event TEXT,outcome TEXT,reason TEXT,issue TEXT,environment TEXT,level TEXT,place TEXT,column INTEGER,framed INTEGER)');
  sql.exec('CREATE TABLE dry_run_decisions(item INTEGER,at INTEGER,action TEXT,applied INTEGER)');
  sql.exec('CREATE TABLE dry_run_clock(released INTEGER)');
  sql.exec('INSERT INTO dry_run_clock VALUES(0)');
  create(['index', 'view', 'trigger']);
 });
}

/** Where an event happened, by the grouping rule itself with the line numbers taken away.
 * Two issues with one place differ by a line number alone. */
async function placeOf({ sentry, environment }: Envelope) {
 if (!sentry) return { environment, level: null, place: null, column: null, framed: 1 };
 const lineless = (stack?: SentryStack) => stack && { ...stack, frames: stack.frames.map(({ lineno, ...frame }) => frame) };
 const { basis } = sentryGroupingInfo({ ...sentry, stacktrace: lineless(sentry.stacktrace), exceptions: sentry.exceptions.map(error => ({ ...error, stacktrace: lineless(error.stacktrace) })) });
 const frames = sentry.exceptions.at(-1)?.stacktrace?.frames ?? sentry.stacktrace?.frames ?? [];
 return { environment, level: sentry.level ?? null, place: await hash(basis), column: (frames.findLast(frame => frame.in_app) ?? frames.at(-1))?.colno ?? null, framed: Number(frames.length > 0) };
}

/** What live delivery does the moment an alert is raised: quiet hours hold it, or it goes. Here it goes nowhere. */
async function settleAlerts(storage: DurableObjectStorage, env: { DB: D1Database; AUTH_ORIGIN: string }, time: number) {
 await holdAlerts(env, time);
 storage.sql.exec("UPDATE alert_intents SET expanded=1,state='queued' WHERE state='pending'");
}

/** Send on what quiet hours held, at each quarter hour the live schedule would look, up to `time`. */
async function endQuietHours(storage: DurableObjectStorage, env: { DB: D1Database; AUTH_ORIGIN: string }, time: number) {
 for (;;) {
  const { last } = storage.sql.exec<{ last: number | null }>(`SELECT MAX(released,(SELECT MIN(created) FROM alert_suppressed WHERE released_at IS NULL)) last FROM dry_run_clock`).one();
  if (last === null) return;
  const next = (Math.floor(last / 900000) + 1) * 900000;
  if (next > time) return;
  if (await releaseQuietHours(env, next)) await settleAlerts(storage, env, next);
  storage.sql.exec('UPDATE dry_run_clock SET released=?', next);
 }
}

/** Judge every alert window that has closed by `time`. The minute schedule does
 * this live; a window in which nothing arrived has no issue to judge. */
async function closeWindows(storage: DurableObjectStorage, env: { DB: D1Database; AUTH_ORIGIN: string }, time: number) {
 for (;;) {
  storage.sql.exec(`UPDATE alert_cursors SET next_start=(SELECT MAX(alert_cursors.next_start,CAST(COALESCE(
    (SELECT MIN(e.received) FROM events e WHERE e.project=alert_cursors.project AND e.received>=alert_cursors.next_start),?)/r.window_ms AS INTEGER)*r.window_ms)
   FROM alert_rules r WHERE r.id=alert_cursors.rule_id)`, time);
  const { due } = storage.sql.exec<{ due: number | null }>(`SELECT MIN(c.next_start+r.window_ms) due
   FROM alert_cursors c JOIN alert_rules r ON r.id=c.rule_id AND r.revision=c.revision AND r.enabled=1`).one();
  await endQuietHours(storage, env, Math.min(due ?? time, time));
  if (due === null || due > time) return;
  if ((await evaluateSpikes(env, due, '', 50)).changed) await settleAlerts(storage, env, due);
 }
}

/** The website a browser would have named as the sender. An app on a server names none. */
export function website(event: WireObject | Envelope): string | undefined {
 const wire = event as WireObject, page = wire.sentry?.request?.url ?? wire.request?.url;
 if (typeof page !== 'string' || !URL.canParse(page) || !/^https?:$/.test(new URL(page).protocol)) return undefined;
 const { origin } = new URL(page), sent = new Request(origin, { headers: { origin } });
 return (wire.sentry ? browserError(sent, { language: wire.language, sdk: wire.sentry.sdk }) : browserError(sent, wire, {})) ? origin : undefined;
}

/** Give events, oldest first, to the live admission code, and between them do what the team did. */
export async function rehearse(storage: DurableObjectStorage, run: Rehearsal, steps: RehearsalStep[]) {
 const { project, origin } = run, db = scratchDatabase(storage), env = { DB: db, AUTH_ORIGIN: origin };
 const admit = async ({ at, raw, stored, sampleRate }: RehearsalEvent) => {
  const site = website(raw ?? stored!);
  const { allowed, foreign, revision, policy, domain } = await ingestOrigin(db, project, site, origin, site && `${site}/`);
  if (!allowed) return { event: null, outcome: 'refused', reason: `${domain.reason} ${site}`, issue: undefined, environment: null, level: null, place: null, column: null, framed: 0 };
  const scope: IngestScope = { project, keyHash: key, foreign, revision, policy, domain, at };
  const request = new Request(origin, { method: 'POST', headers: site ? { origin: site, referer: `${site}/` } : {} });
  const prepared = raw && await prepareException(request, db, project, raw, sampleRate === undefined ? {} : { trace: { sample_rate: sampleRate } });
  const privacy = prepared?.privacy ?? await prepareScrubbing(db, project, stored!);
  const event = prepared?.event ?? normalize(privacy.document);
  // A release registered since then existed from its first event at the latest.
  storage.sql.exec('UPDATE releases SET created=?1 WHERE project=?2 AND name=?3 AND created>?1', at, project, event.release);
  storage.sql.exec('UPDATE release_metadata SET first_seen=?1 WHERE project=?2 AND release=?3 AND first_seen>?1', at, project, event.release);
  // An admitted alert stays a row in the scratch copy. Quiet hours may hold it, and nothing here sends it.
  let alerted = false;
  const response = await admitEvent(new Context(request, { env }), scope, event, await hash(canonical(raw ?? stored)), true, prepared?.identity,
   { jobs: privacy.jobs, onAlertAdmitted() { alerted = true; } });
  if (alerted) await settleAlerts(storage, env, at);
  const { filters, ...answer } = await response.json<{ outcome: string; reason?: string; issue?: string; filters?: string[] }>();
  return { event: event.eventId, ...await placeOf(event), ...answer, ...filters ? { reason: filters.join(' ') } : {} };
 };
 const label = randomAuditLabel();
 await runAuditScope({ actor: { kind: 'ingest', label }, action: 'capture.sentry', subject: { kind: 'project', label }, projectLabel: null }, async () => {
  for (const event of steps) {
   await endArchives(storage, env, event.at);
   await closeWindows(storage, env, event.at);
   if ('decision' in event) { await decide(storage, db, project, event.item, event.at, event.decision); continue; }
   const answer = await admit(event).catch(error => {
    if (error instanceof SentryWireError) return { event: null, outcome: 'rejected', reason: error.reason, issue: undefined, environment: null, level: null, place: null, column: null, framed: 0 };
    throw error;
   });
   // A failure of this copy says nothing about what Spool would have done.
   if (answer.outcome === 'unavailable') throw new Error('The dry run could not replay an event');
   storage.sql.exec('INSERT INTO dry_run_outcomes VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', event.item, event.at, 1 + (event.more ?? 0), answer.event, answer.outcome, answer.reason ?? null, answer.issue ?? null,
    answer.environment, answer.level, answer.place, answer.column, answer.framed);
  }
 });
}

export async function finishRehearsal(storage: DurableObjectStorage, run: Rehearsal): Promise<Rehearsed> {
 const env = { DB: scratchDatabase(storage), AUTH_ORIGIN: run.origin };
 await endArchives(storage, env, run.to);
 await closeWindows(storage, env, run.to);
 // An alert held as the period ends is still sent the next morning.
 await endQuietHours(storage, env, run.to + quietRelease);
 return {
  joinings: await joinSplit(storage, env.DB, run.project),
  decisions: storage.sql.exec<Decided>('SELECT * FROM dry_run_decisions ORDER BY rowid').toArray(),
  unrouted: storage.sql.exec<{ kind: string; at: number; event: string | null }>(`SELECT kind,created at,json_extract(payload,'$.trigger.event') event FROM alerts a
   WHERE NOT EXISTS(SELECT 1 FROM alert_intents i WHERE i.alert_id=a.id) ORDER BY created`).toArray(),
  reopened: storage.sql.exec<{ issue: string; at: number }>("SELECT issue,ended at FROM issue_suppressions WHERE state='expired' ORDER BY ended").toArray(),
  outcomes: storage.sql.exec<Outcome>('SELECT * FROM dry_run_outcomes ORDER BY rowid').toArray(),
  // An alert counts once a rule that is on has picked it up, however many places it goes to.
  alerts: storage.sql.exec<Omit<RehearsedAlert, 'rules'> & { rules: string }>(`SELECT a.issue,a.kind,a.created at,json_extract(a.payload,'$.trigger.event') event,json_extract(a.payload,'$.window.decision.start') start,
    (SELECT MAX(x.released_at) FROM alert_intents i JOIN alert_suppressed x ON x.delivery_id=i.id WHERE i.alert_id=a.id) held,
    (SELECT json_group_array(rule_id) FROM (SELECT i.rule_id FROM alert_intents i WHERE i.alert_id=a.id ORDER BY i.rule_id)) rules
   FROM alerts a WHERE EXISTS(SELECT 1 FROM alert_intents i WHERE i.alert_id=a.id) ORDER BY a.created`).toArray().map(alert => ({ ...alert, rules: JSON.parse(alert.rules) as string[] })),
 };
}
