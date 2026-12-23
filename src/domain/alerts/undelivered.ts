import branding from '../../branding.json' with { type: 'json' };
import { heldBack } from '../agent-door/held-words';
import { text } from '../agent-projection';
import { statement as s } from './types';

type Delivery = {channel: string; state: string; code: string | null; issue: string | null};
/** Why an alert has not arrived and what a person can do, in the same words on every surface. */
export function undeliveredReason({channel, state, code, issue}: Delivery) {
 const mail = channel === 'mail', service = mail ? 'mail service' : 'receiver', message = mail ? 'mail' : 'message';
 const settle = issue ? 'Open the issue and acknowledge it' : 'Look at this alert now';
 const held = heldBack(code);
 if (held) return {why: `${held.why}${held.waiting ? '' : ` ${branding.name} does not send it.`}`, next: `${settle}. Then open Agents, where you decide how this rule sends.`};
 if (state === 'uncertain') return {why: `The ${service} gave no clear answer, so the ${message} may not have arrived. ${branding.name} has stopped trying.`,
  next: `${settle}. Then check the ${service}. In Alerts, under Needs attention, confirm the ${message} or send it again.`};
 if (state === 'rejected') return {why: code?.endsWith('rate_limited') ? `The ${service} kept refusing because of its sending limit. ${branding.name} has stopped trying.` : `The ${service} refused the ${message}.`,
  next: `${settle}. Then check the destination and its ${mail ? 'mail settings' : 'key'}, and send a test in Alerts.`};
 if (state === 'blocked') return {why: `${branding.name} could not send it. The rule, the destination or the people it goes to changed, or a setting is missing.`,
  next: `${settle}. Then check the rule and its destination in Alerts.`};
 return {why: state === 'retrying' ? `The ${service} has not taken the ${message} yet. ${branding.name} keeps trying.` : 'It is still waiting to be sent.',
  next: `${issue ? 'Open the issue' : 'Look at this alert'} now. The ${message} still goes out by itself when sending works again.`};
}

/** For a delivery `h` and its issue `i`: the rule still wants this alert and nobody has taken the issue. */
export const stillWanted = `h.historical=0 AND h.code IS NOT 'retention_removed' AND (i.id IS NULL OR i.state='open')
 AND EXISTS(SELECT 1 FROM alert_rules w WHERE w.project=h.project AND w.id=h.rule_id AND w.enabled=1)`;
const metricFor = 7 * 86400000;

/** Alerts that have not arrived, per project: the failed ones and those overdue by five minutes, newest first. */
export async function undeliveredAlerts(db: D1Database, projects: string[], time = Date.now(), listed = 5) {
 type Found = {count: number; alerts: Record<string, unknown>[]};
 const found = new Map<string, Found>();
 if (!projects.length) return found;
 // Follow-up holds one open item for each of them, so this reads open work and not all history.
 const rows = (await s(db, `SELECT * FROM (SELECT h.project,h.id delivery,h.alert_id alert,a.kind,a.issue,h.channel,h.state,h.code,h.attempts,h.created since,json_extract(a.payload,'$.title') title,
   COUNT(*) OVER (PARTITION BY h.project) total,ROW_NUMBER() OVER (PARTITION BY h.project ORDER BY h.created DESC,h.id) place
  FROM json_each(?) p CROSS JOIN follow_up_attention f ON f.project=p.value AND f.state IN ('overdue','uncertain','blocked','failed','queued') AND f.source='alert' AND f.historical=0
  JOIN alert_history h ON h.id=f.source_id AND h.project=f.project JOIN alerts a ON a.id=h.alert_id LEFT JOIN issues i ON i.id=a.issue AND i.project=a.project
  WHERE h.state IN ('pending','queued','sending','retrying','uncertain','blocked','rejected') AND (i.id IS NOT NULL OR h.created>?) AND ${stillWanted})
  WHERE place<=? ORDER BY project,place`, JSON.stringify(projects), time - metricFor, listed).all<Delivery & {project: string; title: string | null; total: number; place: number}>()).results;
 for (const {project, total, place, title, ...row} of rows) {
  if (!found.has(project)) found.set(project, {count: total, alerts: []});
  found.get(project)!.alerts.push({...row, title: text(title) || 'Alert', ...undeliveredReason(row)});
 }
 return found;
}

/** Adds `undelivered` to each project that has such alerts. */
export async function withUndelivered<T extends Record<string, unknown>>(db: D1Database, projects: T[]) {
 const found = await undeliveredAlerts(db, projects.map(project => String(project.id)));
 return projects.map(project => found.has(String(project.id)) ? {...project, undelivered: found.get(String(project.id))} : project);
}
