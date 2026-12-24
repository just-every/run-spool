// The owner hears of refused errors once a day and of a project that is filling up once, never once an error.
import branding from '../../branding.json';
import { minuteBudget } from '../capture-reserve';
import type { Room } from '../scheduled/calls';
import { primaryShortIdSql } from '../short-ids/lookup';
import { line } from './payload';
import { alertServiceBatch } from './service-batch';
import { scrubDigest } from './digest-text';
import { statement as s, type AlertEnvironment } from './types';

/** What a sender is answered 429 for. */
export const refusedReasons = "('rate_limited','key_rate_limited','budget')";
const kept = 10000, nearlyFull = 8000, emptiedAgain = 6000;
const day = (window: string) => `strftime('%Y-%m-%d',${window}/1000,'unixepoch')`;
const told = (project: string, kind: string, period: string) =>
 `EXISTS(SELECT 1 FROM alert_scheduled_mail m WHERE m.project=${project} AND m.kind='${kind}' AND m.scope='personal' AND m.period=${period})`;

// The minute run reads the last ten minutes only, so a missed run or two loses no notice and a long history costs nothing.
const refused = (minute: string) => `FROM projects p CROSS JOIN outcomes o ON o.project=p.id AND o.window>=${minute}-600000
 AND o.reason IN ${refusedReasons} AND o.count>0 WHERE NOT ${told('p.id', 'refused', day('o.window'))}`;
const filling = `FROM spool_capacity_counts n WHERE n.kind='events' AND n.n>=${nearlyFull} AND NOT ${told('n.project', 'nearly_full', "'current'")}`;
// A project that emptied again may be told of the next time it fills.
const emptied = `project IN (SELECT project FROM spool_capacity_counts WHERE kind='events' AND n<${emptiedAgain}) AND kind='nearly_full' AND period='current'`;

export const capacityDue = (minute: string) =>
 `EXISTS(SELECT 1 ${refused(minute)}) OR EXISTS(SELECT 1 ${filling}) OR EXISTS(SELECT 1 FROM alert_scheduled_mail WHERE ${emptied})`;

const number = (value: number) => value.toLocaleString('en-US');
const remove = 'under Settings, Data & archive, remove errors received before a date you choose or keep errors for fewer days.';
type Refused = { name: string; period: string; rate_limited: number; key_rate_limited: number; budget: number; common: string | null };

function refusedText(row: Refused) {
 const total = row.rate_limited + row.key_rate_limited + row.budget;
 return [`${branding.name} refused errors${row.key_rate_limited ? ' or traces' : ''} in ${row.name}`,
  `${number(total)} so far on ${row.period} (UTC), and the number can still grow. They are not kept.`,
  row.common && `Of the errors it kept in these minutes, this one came most often: ${row.common}`,
  row.rate_limited && `${number(row.rate_limited)} came faster than the ${minuteBudget} a minute a project may send. Mend the error that comes most often, or let the SDK send only a part of them (sampleRate).`,
  row.key_rate_limited && `${number(row.key_rate_limited)} errors or traces were over the limit set for their capture key. The limit is under Settings, Projects & keys.`,
  row.budget && `${number(row.budget)} found the project full: it keeps ${number(kept)} errors. To take new ones again, ${remove}`,
  'Capture shows the count of the last 24 hours as it is now. This mail comes at most once a day for a project.'].filter(Boolean).join('\n');
}
const fillingText = (name: string, n: number) => [`${branding.name} is ${Math.floor(n / kept * 100)} per cent full for ${name}`,
 `It keeps ${number(n)} of at most ${number(kept)} errors. At ${number(kept)} it refuses every new one.`,
 `To make room, ${remove}`,
 'This mail comes once each time a project fills up.'].join('\n');

// One notice takes two calls; the mail and the notices after it look at their queues with five more.
const noticeCalls = 7;
/** Queues the notices the probe found due, two projects of a kind a run and fewer when it has little room left. Their period is
 * their identity: overlapping runs add one. */
export async function queueCapacityNotices(env: AlertEnvironment, time: number, room: Room) {
 if (!room(noticeCalls + 1)) return;
 const db = env.DB, minute = Math.floor(time / 60000) * 60000;
 const [refusals, full, empty] = await db.batch<any>([
  s(db, `WITH due AS (SELECT DISTINCT p.id project,p.name,${day('o.window')} period ${refused('?')} LIMIT 2)
   SELECT due.*,${['rate_limited', 'key_rate_limited', 'budget'].map(reason =>`COALESCE((SELECT SUM(count) FROM outcomes WHERE project=due.project
    AND window>=unixepoch(due.period)*1000 AND window<unixepoch(due.period)*1000+86400000 AND reason='${reason}'),0) ${reason}`).join(',')},
   (SELECT i.title||COALESCE(' ('||${primaryShortIdSql('i')}||')','') FROM (SELECT issue FROM events WHERE project=due.project AND historical=0 AND received>=?-600000
    GROUP BY issue ORDER BY COUNT(*) DESC,issue LIMIT 1) top JOIN issues i ON i.id=top.issue AND i.project=due.project) common FROM due`, minute, minute),
  s(db, `SELECT n.project,(SELECT name FROM projects WHERE id=n.project) name,n.n ${filling} LIMIT 2`),
  s(db, `SELECT id,project FROM alert_scheduled_mail WHERE ${emptied} LIMIT 2`),
 ]);
 const add = (project: string, kind: string, period: string, body: string) => alertServiceBatch(env, project, [
  s(db, `INSERT INTO alert_scheduled_mail(id,project,kind,scope,period,body,created,updated) VALUES(?,?,?,'personal',?,?,?,?)
   ON CONFLICT(project,kind,scope,period) DO NOTHING`, crypto.randomUUID(), project, kind, period, scrubDigest(body), time, time)]);
 for (const row of refusals.results) if (room(noticeCalls)) await add(row.project, 'refused', row.period, refusedText({ ...row, name: line(row.name), common: row.common && line(row.common) }));
 for (const row of full.results) if (room(noticeCalls)) await add(row.project, 'nearly_full', 'current', fillingText(line(row.name), row.n));
 for (const row of empty.results) if (room(noticeCalls)) await alertServiceBatch(env, row.project,
  [s(db, `UPDATE alert_scheduled_mail SET period=id WHERE id=? AND period='current'`, row.id)]);
}

/** The page where the owner acts on a notice, by its kind. */
export const noticePages: Record<string, string> = { refused: 'capture', nearly_full: 'settings#settings-data' };
