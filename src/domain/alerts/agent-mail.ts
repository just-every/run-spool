import type { Bindings } from '../../auth/bindings';
import type { Destination } from './destinations.server';
import type { MailAttribution } from './mail-config';
import type { Recipient } from './targets';
import type { AlertEnvironment, QueuedAlertMail } from './types';
import { rulingFor, rulingKey, type Saved } from '../agent-door/rulings';
import { isOld, settled } from '../agent-door/standing-send';
import { dispatchStanding, inStandingWork, ruleAttribution, savedRulings } from '../agent-door/standing';
import { placeKey } from '../agent-door/standing-yes';
import { statement as s } from './types';

const saved = (job: QueuedAlertMail): Saved => ({kind: 'alert', project: job.project, id: job.rule_id, revision: job.rule_revision, channel: job.channel});

/** Sorts out due mail of rules that agents saved. What may leave without a question is Spool's own mail like any
 * other. Of the rest, one message a run goes through the agent door, which asks a person or counts it; the others
 * go behind the mail that is due, and those that may not leave now are settled. */
export async function agentMail(env: AlertEnvironment, db: D1Database, jobs: QueuedAlertMail[], clock: () => number, destination: (job: QueuedAlertMail) => Destination | Error, kept: (job: QueuedAlertMail) => Promise<Recipient[] | undefined>) {
 const own: QueuedAlertMail[] = [], attributions = new Map<string, MailAttribution>(), statements: D1PreparedStatement[] = [];
 const delegated = jobs.filter(job => job.standing);
 if (!delegated.length || inStandingWork(env.DB)) return {own: jobs, attributions, statements, door: null};
 const bound = {...env, DB: db} as Bindings & AlertEnvironment, rulings = await savedRulings(bound, delegated.map(saved), clock), time = clock();
 let door: (() => Promise<unknown>) | null = null;
 for (const job of jobs) {
  let ruling = job.standing ? rulings.get(rulingKey(saved(job))) : undefined;
  if (ruling?.yes?.audience) {
   const place = destination(job);
   // A place that cannot be read is refused with every other mail, before anything is claimed.
   if (!(place instanceof Error)) ruling = rulingFor(ruling, place.kind === 'target' ? (await kept(job) ?? []).map(row => `member:${row.member}`) : [await placeKey(env, place)]);
  }
  if (!ruling || ruling.state === 'itself' && !ruling.counted) {
   if (ruling) attributions.set(job.id, ruleAttribution(ruling));
   own.push(job);
  } else if (ruling.state === 'held' && !isOld(job, time)) statements.push(...settled(db, 'alert-mail', job, {code: ruling.code!}, time));
  else if (!door) { const known = ruling; door = () => dispatchStanding(bound, 'alert-mail', job.id, clock, known); }
  else statements.push(s(db, `UPDATE alert_mail_jobs SET next_at=? WHERE id=? AND state='queued' AND next_at<?`, time, job.id, time));
 }
 return {own, attributions, statements, door};
}
