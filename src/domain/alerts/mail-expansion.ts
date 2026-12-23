import { intentRecipients } from './targets';
import { authorizedMailDestinations, destinationHash, mailKey } from './destinations.server';
import { mailConfigured } from './mail-config';
import { mailPauses, mailTries, repeatable } from './mail-retry';
import { mailMessage } from './payload';
import { alertBody } from '../stored-text';
import { validateMessage } from '../../modules/mail/src/core/validation.mjs';
import { meterCalls } from '../scheduled/calls';
import { statement as s } from './types';
import type { AlertEnvironment, Intent } from './types';

export type Expansion = 'queued' | 'blocked' | null;
// Resolving a member or team target's recipients takes up to seven calls; the
// batch and a rare identity-conflict follow-up take two more.
const targetCalls = 7, commitCalls = 2;

export const blockReason = (error: unknown) => (error as Error).message === 'egress_unconfigured' ? 'egress_unconfigured' : 'configuration_or_authority';
export const blockIntent = (db: D1Database, id: string, reason: string) =>
 s(db, `UPDATE alert_intents SET state='blocked',code=? WHERE id=? AND expanded=0 AND state IN ('pending','blocked') AND (state,code) IS NOT ('blocked',?)`, reason, id, reason);

type Prepared = {intent: Intent; at: number; mail: boolean};

/** Expands mail intents into queued mail jobs with one destination lookup and
 * one D1 batch. Intents are taken in order while member and team recipient
 * resolution fits `allowance` calls; the outcomes cover
 * the taken prefix; `trailing` statements for that prefix join the same batch. Every write rechecks the intent's state, so a concurrent
 * expansion of the same intent cannot queue it twice. */
export async function expandMailIntents(env: AlertEnvironment, intents: Intent[], time: number, allowance = Infinity, trailing?: (taken: number) => D1PreparedStatement[]) {
 const meter = meterCalls(env.DB), db = meter.db, metered = {...env, DB: db}, repeats = repeatable(env);
 const lookups = await authorizedMailDestinations(metered, intents);
 const prepared: Prepared[] = [], statements: D1PreparedStatement[] = [];
 const fits = (calls: number) => !prepared.length || meter.used() + calls + commitCalls <= allowance;
 for (const intent of intents) {
  try {
   // An intent routed before a scrubber change is delivered with today's scrub.
   const body = alertBody(intent.body)!, current = [];
   if (body !== intent.body) current.push(s(db, 'UPDATE alert_intents SET body=? WHERE id=? AND body=?', body, intent.id, intent.body));
   const destination = lookups.get(mailKey(intent))!;
   if (destination instanceof Error) throw destination;
   mailConfigured(env);
   if (destination.kind === 'target' && !fits(targetCalls)) break;
   const recipients = destination.kind === 'target' ? (await intentRecipients(metered, {...intent, body}, destination, time)).map(r => r.email) : destination.recipient!;
   const message = mailMessage(intent.id, body, destination.projectName, env.MAIL_FROM!, recipients, env.MAIL_PROVIDER); validateMessage(message, env.MAIL_PROVIDER);
   const digest = await destinationHash(env, JSON.stringify([recipients, env.MAIL_FROM, env.MAIL_PROVIDER])), encoded = JSON.stringify(message);
   statements.push(...current);
   prepared.push({intent, at: statements.length, mail: true});
   statements.push(
    s(db, `INSERT INTO alert_mail_jobs(id,project,message,destination_hash,next_at${repeats ? ',max_attempts,retry_delays' : ''}) SELECT ?,?,?,?,?${repeats ? `,${mailTries},'${JSON.stringify(mailPauses)}'` : ''}
     WHERE EXISTS(SELECT 1 FROM alert_intents WHERE id=? AND project=? AND state IN ('pending','blocked') AND code IS NOT 'retention_removed')
     ON CONFLICT(id) DO NOTHING`, intent.id, intent.project, encoded, digest, time, intent.id, intent.project),
    s(db, `UPDATE alert_intents SET expanded=1,state='queued',code=NULL
     WHERE id=? AND project=? AND state IN ('pending','blocked') AND code IS NOT 'retention_removed'
     AND EXISTS(SELECT 1 FROM alert_mail_jobs WHERE id=? AND project=? AND message=? AND destination_hash=?)`,
     intent.id, intent.project, intent.id, intent.project, encoded, digest),
    s(db, `SELECT 1 FROM alert_mail_jobs WHERE id=? AND project=? AND (message<>? OR destination_hash<>?)`, intent.id, intent.project, encoded, digest),
   );
  } catch (error) {
   prepared.push({intent, at: statements.length, mail: false});
   statements.push(blockIntent(db, intent.id, blockReason(error)));
  }
 }
 const after = trailing?.(prepared.length) ?? [];
 const results = statements.length + after.length ? await db.batch([...statements, ...after]) : [];
 // A job already queued with another message or recipient set is a conflict, never a second send.
 const conflicts = prepared.filter(p => p.mail && results[p.at + 2].results.length);
 const blocked = conflicts.length ? await db.batch(conflicts.map(p => blockIntent(db, p.intent.id, 'configuration_or_authority'))) : [];
 const outcomes = new Map<string, Expansion>();
 for (const p of prepared) {
  const conflict = conflicts.indexOf(p);
  if (conflict >= 0) outcomes.set(p.intent.id, blocked[conflict].meta.changes ? 'blocked' : null);
  else if (p.mail) outcomes.set(p.intent.id, results[p.at + 1].meta.changes ? 'queued' : null);
  else outcomes.set(p.intent.id, results[p.at].meta.changes ? 'blocked' : null);
 }
 return {outcomes, calls: meter.used(), taken: prepared.length};
}
