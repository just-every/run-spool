import { activeOwnerEmail, ownerMailbox } from './owner-mailbox';
import { authorizedMembersStatement, type Recipient } from './targets';
import type { Bindings } from '../../auth/bindings';
import { auditLabelFromLookup, auditLabelStatements, subjectBinding } from '../audit/identity';
import { auditStatement } from '../audit/record';
import type { AuditFact } from '../audit/types';
import { recipientsAllowed } from '../../auth/mail-policy.mjs';
import { validateMessage } from '../../modules/mail/src/core/validation.mjs';
import { authorizedMailDestinations, destinationHash, mailKey } from './destinations.server';
import { askedFor, mailOutcome } from './mail';
import { mailConfigured, type MailAttribution } from './mail-config';
import { lateAfter, mailWindow, repeatable } from './mail-retry';
import type { MailSend, MailSent } from './mail-send';
import { meterCalls } from '../scheduled/calls';
import { statement as s } from './types';
import type { AlertEnvironment, QueuedAlertMail } from './types';

// The destination lookup, the claim with its audit labels and final authority
// read, the started facts and the finish: four calls for any number of
// messages. Each claim covers the transport's 15-second limit for every
// earlier send in the run.
const fixedCalls = 4, claimMs = 60000, sendMs = 15000;

type Authority = {id: string; claim_until: number; message: string; agent_attribution: string | null; raised: number; overtaken: string | null; recipients: string | null};
type Ready = {job: QueuedAlertMail; claim: string; claimedAt: number};

/** Delivers queued alert mail in queue order with a fixed number of D1 calls;
 * `send` carries the claimed messages to the provider and returns each result.
 * Jobs for member and team targets are taken while their recipient read fits
 * `allowance`; the rest stay queued. A delegated job goes through the agent
 * door on its own, one per run. Returns the D1 calls used. */
export async function deliverMailJobs(env: AlertEnvironment, jobs: QueuedAlertMail[], clock: () => number, allowance: number, send: (items: MailSend[]) => Promise<MailSent[]>, attribution?: MailAttribution | null) {
 const meter = meterCalls(env.DB), db = meter.db, metered = {...env, DB: db};
 // A delegated job the agent door does not own continues on this native path, so every job is looked up.
 const lookups = await authorizedMailDestinations(metered, jobs);
 let kept: Promise<Map<string, Recipient[]>> | undefined, standing = false;
 const ownerJobs = new Set<string>();
 const repeats = repeatable(env), ready: QueuedAlertMail[] = [], blocked: D1PreparedStatement[] = [];
 const fits = (calls: number) => !(ready.length + blocked.length) || meter.used() + ownerJobs.size + calls + fixedCalls - 1 <= allowance;
 for (const job of jobs) {
  // A mail that may have gone out is never repeated once the provider may have dropped its key.
  if (job.unconfirmed && !job.asked && repeats && clock() > job.first_try! + mailWindow) {
   blocked.push(s(db, `UPDATE alert_mail_jobs SET state='uncertain' WHERE id=? AND state='queued'`, job.id));
   continue;
  }
  if (job.standing) {
   // Custody is recorded atomically with a rule revision. A delegated job
   // still goes through the live standing authority check before it can send.
   if (standing) continue;
   standing = true;
   // The agent door recognizes its own worker database by identity, so it gets the unmetered binding.
   const {dispatchStanding} = await import('../agent-door/standing');
   if (await dispatchStanding(env as Bindings & AlertEnvironment, 'alert-mail', job.id, clock)) {
    // One that waits for a person goes behind the others, so it holds up neither them nor their requests.
    const now = clock();
    await s(db, `UPDATE alert_mail_jobs SET next_at=? WHERE id=? AND state='queued' AND next_at<=?`, now, job.id, now).run();
    continue;
   }
  }
  try {
   const destination = lookups.get(mailKey(job))!;
   if (destination instanceof Error) throw destination;
   mailConfigured(env);
   let recipients: string | string[] = destination.recipient!;
   if (destination.kind === 'target') {
    if (!kept && !fits(1)) break;
    kept ??= keptRecipients(db, jobs);
    const rows = (await kept).get(job.id);
    if (!rows?.length) throw new Error('no_recipients');
    recipients = rows.map(r => r.email);
   }
   if (!recipientsAllowed(env, [recipients].flat())) throw 0;
   if (await destinationHash(env, JSON.stringify([recipients, env.MAIL_FROM, env.MAIL_PROVIDER])) !== job.destination_hash) throw 0;
   validateMessage(JSON.parse(job.message), env.MAIL_PROVIDER);
   if (destination.kind !== 'target' && destination.followsOwner) {
    if (!fits(1)) break;
    ownerJobs.add(job.id);
   }
   ready.push(job);
  } catch {
   blocked.push(s(db, `UPDATE alert_mail_jobs SET state='blocked',code='preflight_failed' WHERE id=? AND state='queued'`, job.id));
  }
 }
 if (!ready.length) {
  if (blocked.length) await db.batch(blocked);
  return meter.used();
 }
 const service = await auditLabelStatements(db, {kind: 'service', authority: 'mail'});
 const subjects = await Promise.all(ready.map(job => auditLabelStatements(db, subjectBinding('delivery', job.id))));
 const labels = [...service, ...subjects.flat()];

 // Resolve the audit labels, claim every job and read the final durable authority in one transaction.
 const claimedAt = clock(), claims = ready.map((job, k): Ready => ({job, claim: crypto.randomUUID(), claimedAt}));
 const projects = [...new Set(ready.map(job => job.project))];
 const claimed = await db.batch([
  ...blocked,
  ...labels,
  ...claims.flatMap(({job, claim}, k) => [
   s(db, `UPDATE alert_mail_jobs SET state='sending',agent_attribution=coalesce(agent_attribution,?),attempts=attempts+1,claim=?,claim_until=? WHERE id=? AND state='queued' AND next_at<=? AND attempts<max_attempts RETURNING id`,
    attribution ? JSON.stringify(attribution) : null, claim, claimedAt + claimMs + k * sendMs, job.id, claimedAt),
   s(db, `INSERT INTO alert_mail_attempts(id,delivery_id,number,started) SELECT claim,id,attempts,? FROM alert_mail_jobs WHERE id=? AND claim=?`, claimedAt, job.id, claim),
  ]),
  // This final authorization read prevents a queued revoked revision from starting an effect.
  // An alert that waited is also checked against what happened to its issue or its condition meanwhile.
  s(db, `SELECT j.id,j.claim_until,j.message,j.agent_attribution,i.created raised,
    CASE WHEN j.attempts>1 OR i.created<=? THEN CASE WHEN ${askedFor('j')} THEN NULL
     WHEN EXISTS(SELECT 1 FROM alert_metric_events m JOIN alert_metric_events n ON n.project=m.project AND n.rule_id=m.rule_id AND n.at>m.at WHERE m.id=i.alert_id) THEN 'metric_changed'
     ELSE (SELECT 'issue_'||x.state FROM alerts a JOIN issues x ON x.project=a.project AND x.id=a.issue WHERE a.id=i.alert_id AND x.state IN ('resolved','suppressed')) END END overtaken,
    (SELECT recipients FROM alert_intent_recipients WHERE intent=i.id AND project=i.project) recipients
   FROM json_each(?) c JOIN alert_mail_jobs j ON j.id=json_extract(c.value,'$[0]') AND j.claim=json_extract(c.value,'$[1]')
   JOIN alert_intents i ON i.id=j.id JOIN alert_rules r ON r.id=i.rule_id AND r.revision=i.rule_revision AND r.enabled=1
   LEFT JOIN alert_destinations d ON d.project=i.project AND d.id=i.destination
   WHERE i.state<>'snoozed' AND j.state='sending' AND j.claim_until>?
   AND (d.recipient IS NOT '${ownerMailbox}' OR (json_array_length(j.message,'$.to')=1 AND json_extract(j.message,'$.to[0]')=${activeOwnerEmail}))`, claimedAt - lateAfter, JSON.stringify(claims.map(c => [c.job.id, c.claim])), claimedAt),
  ...projects.map(project => authorizedMembersStatement(db, project)),
 ]);
 const named = claimed.slice(blocked.length, blocked.length + labels.length), results = claimed.slice(blocked.length + labels.length);
 const actor = {kind: 'service' as const, label: auditLabelFromLookup(named[1])};
 const fact = (k: number, outcome: AuditFact['outcome'], created: number) => auditStatement(db, {source: 'service', actor,
  subject: {kind: 'delivery', label: auditLabelFromLookup(named[3 + 2 * k])}, action: 'notification.attempt', outcome, created});
 const authority = new Map((results[2 * claims.length].results as Authority[]).map(row => [row.id, row]));
 const members = new Map(projects.map((project, k) => [project, results[2 * claims.length + 1 + k].results as Recipient[]]));
 const finish: D1PreparedStatement[] = [], sends: {k: number; claim: Ready; row: Authority}[] = [];
 claims.forEach((claim, k) => {
  if (!results[2 * k].results.length) return;
  const row = authority.get(claim.job.id);
  const current = members.get(claim.job.project) ?? [];
  const authorized = row && (row.recipients === null || (JSON.parse(row.recipients) as Recipient[]).every(r => current.some(m => m.member === r.member && m.email === r.email)));
  if (!row || row.claim_until <= clock()) finish.push(...finishMail(db, claim, 'blocked', 'rule_revoked', null, clock(), null));
  else if (!authorized) finish.push(...finishMail(db, claim, 'blocked', 'recipient_authority_changed', null, clock(), null));
  else if (row.overtaken) finish.push(...finishMail(db, claim, 'cancelled', row.overtaken, null, clock(), null));
  else sends.push({k, claim, row});
 });
 // The attempt is an effect outside this database: `started` before it, one outcome after.
 if (sends.length) await db.batch(sends.map(({k}) => fact(k, 'started', clock())));
 const sent = sends.length ? await send(sends.map(({claim, row}) => ({id: claim.job.id, message: row.message, attribution: row.agent_attribution, claimUntil: row.claim_until, ...(claimedAt - row.raised >= lateAfter ? {raised: row.raised} : {}), ...(ownerJobs.has(claim.job.id) ? {ownerClaim:claim.claim} : {})}))) : [];
 for (const [index, {k, claim}] of sends.entries()) {
  const result = sent[index];
  // A send never starts once its claim has lapsed; recovery closes that claim.
  if (result.lapsed) continue;
  const status = result.status ?? 'uncertain', {job} = claim, unconfirmed = repeats && (status === 'uncertain' || !!job.unconfirmed);
  const pause = JSON.parse(job.retry_delays)[job.attempts], next = result.finished + pause;
  // A refusal for rate always waits for another try. An unclear answer does so only where the provider
  // recognizes the repeat, and only while it still keeps the first try's key.
  const again = (status === 'rate_limited' || status === 'uncertain' && repeats) && pause !== undefined && job.attempts + 1 < job.max_attempts
   && !(unconfirmed && next > (job.first_try ?? claim.claimedAt) + mailWindow);
  const state = again ? 'queued' : status === 'development' ? 'accepted' : status === 'rate_limited' ? (unconfirmed ? 'uncertain' : 'rejected') : status;
  const code = result.status === null ? 'response_unknown' : result.code ?? `mail_${status}`;
  finish.push(...finishMail(db, claim, state, code, result.receipt, result.finished, again ? next : null, status === 'uncertain' ? status : state), fact(k, mailOutcome(status), result.finished));
 }
 if (finish.length) await db.batch(finish);
 return meter.used() + sends.filter(({claim}) => ownerJobs.has(claim.job.id)).length;
}

async function keptRecipients(db: D1Database, jobs: QueuedAlertMail[]) {
 const rows = (await s(db, `SELECT intent,recipients FROM alert_intent_recipients WHERE intent IN (SELECT json_extract(value,'$[0]') FROM json_each(?))
  AND project=(SELECT json_extract(value,'$[1]') FROM json_each(?) WHERE json_extract(value,'$[0]')=intent)`,
  JSON.stringify(jobs.map(job => [job.id, job.project])), JSON.stringify(jobs.map(job => [job.id, job.project]))).all<{intent: string; recipients: string}>()).results;
 return new Map(rows.map(row => [row.intent, JSON.parse(row.recipients) as Recipient[]]));
}

function finishMail(db: D1Database, {job, claim}: Ready, state: string, code: string, receipt: string | null, time: number, next: number | null, attempt = state) {
 return [
  s(db, `UPDATE alert_mail_attempts SET finished=?,state=?,code=? WHERE id=? AND finished IS NULL AND EXISTS(SELECT 1 FROM alert_mail_jobs WHERE id=? AND claim=? AND state='sending' AND claim_until>?)`, time, attempt, code, claim, job.id, claim, time),
  s(db, `UPDATE alert_mail_jobs SET state=?,code=?,receipt=?,next_at=?,claim=NULL,claim_until=NULL WHERE id=? AND claim=? AND state='sending' AND claim_until>?`, state, code, receipt, next ?? time, job.id, claim, time),
 ];
}
