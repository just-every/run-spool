import type { History, OldCase } from './history';
import type { Outcome, Rehearsed, RehearsedAlert } from './rehearsal';

export type Better = 'old' | 'new' | 'same' | null;
export type Compared = { number: number; ref?: string; title: string; kind: string; at: string; old: string; new: string; better: Better; note?: string; link?: string };
export type Measure = { label: string; old: string | null; new: string; better: Better };
export type Report = {
 basis: 'replay'; period: { from: string; to: string }; ran_at: string; source: string; cases: number; headline: string;
 measures: Measure[]; not_compared: string[]; all: Compared[];
};

const n = (count: number, one: string, many = one + 's') => `${count.toLocaleString('en')} ${count === 1 ? one : many}`;
const times = (count: number) => count === 1 ? 'once' : count === 2 ? 'twice' : `${count.toLocaleString('en')} times`;
const iso = (time: number) => new Date(time).toISOString();
const moment = (time: number) => iso(time).slice(0, 16).replace('T', ' ') + ' UTC';
const unseen: Record<string, string> = {
 check: 'Spool would not see this. It passes check-ins on to Uptime and raises no alert about them.',
 performance: 'Spool would not see this. It opens issues for errors, not for slow pages or requests.',
 other: 'Spool would not see this. It opens issues for errors only.',
};
const refusals: Record<string, string> = {
 minute_budget: 'too many events arrived in the same minute',
 missing_release_register_required: 'your release rule needs a registered release, and these events name none',
 unregistered_release_or_build: 'your release rule needs a registered release, and theirs is not registered',
};

type Judged = { item: OldCase; given: number; seen: Outcome[]; issues: string[]; sent: RehearsedAlert[]; row: Omit<Compared, 'number'> };

function judge(item: OldCase, outcomes: Outcome[], result: Rehearsed, members: Map<string, Set<number>>, cases: OldCase[], index: number, watched: boolean): Judged {
 const seen = outcomes.filter(event => event.outcome === 'accepted'), issues = [...new Set(seen.map(event => event.issue!))];
 // An issue alert names the event that caused it. A frequency alert covers the events in its window.
 const raised = result.alerts.filter(alert => alert.event ? seen.some(event => event.event === alert.event)
  : seen.some(event => event.issue === alert.issue && event.at >= alert.start! && event.at < alert.at));
 const sent = raised.filter(alert => !alert.held), held = raised.filter(alert => alert.held);
 const told = item.alerts;
 const row: Judged['row'] = {
  ref: item.ref, title: item.title, kind: item.kind, at: iso(item.at), link: item.link, better: null, new: '',
  old: `${item.kind === 'error' ? n(item.count, 'event') : `Recorded ${times(item.count)}`}, ${told === undefined ? 'alerts unknown' : told ? `told someone ${times(told)}` : 'told nobody'}.`,
 };
 const done = { item, given: outcomes.length, seen, issues, sent, row };
 if (item.kind === 'performance' && watched) return Object.assign(done, { row: { ...row, new: 'Not judged. An alert rule here watches figures for the whole project, and a dry run does not run it.' } });
 if (item.kind !== 'error') return Object.assign(done, { row: { ...row, new: unseen[item.kind], better: 'old' as const } });
 if (!outcomes.length) return Object.assign(done, { row: { ...row, new: 'Not judged. None of its events were available to replay.' } });
 if (!seen.length) {
  const filtered = outcomes.every(event => event.outcome === 'filtered');
  return Object.assign(done, { row: { ...row, better: filtered ? null : 'old' as const,
   new: filtered ? 'Left out by the filters set in this project.' : `Not kept: ${refusals[outcomes[0].reason ?? ''] ?? 'Spool could not read its events'}.` } });
 }
 const shared = [...new Set(issues.flatMap(issue => [...members.get(issue)!]))].filter(other => other !== index);
 const earlier = result.alerts.find(alert => !alert.held && issues.includes(alert.issue));
 const kept = issues.length > 1 ? `Split into ${n(issues.length, 'issue')}` : shared.length ? `One issue, shared with ${n(shared.length, 'other problem')} here` : 'One issue';
 row.new = `${kept}. ${sent.length ? `Told someone ${times(sent.length)}${sent.length > 1 ? ', first' : ''} at ${moment(sent[0].at)}.`
  : held.length ? `Quiet hours held its alert at ${moment(held[0].at)} until someone releases it.` : 'No alert.'}`;
 const notes: string[] = [];
 if (shared.length) notes.push(`Same issue as ${shared.slice(0, 2).map(other => `“${cases[other].title.slice(0, 50)}”`).join(', ')}${shared.length > 2 ? ` and ${shared.length - 2} more` : ''}.`);
 if (sent.length && held.length) notes.push(`Quiet hours held ${n(held.length, 'more alert')}.`);
 if (!sent.length && earlier && shared.length) notes.push(`Spool had already told someone about that issue at ${moment(earlier.at)}.`);
 const lost = outcomes.filter(event => event.outcome !== 'accepted');
 if (lost.length) notes.push(`${lost.length} of ${n(outcomes.length, 'event')} not kept${refusals[lost[0].reason ?? ''] ? `: ${refusals[lost[0].reason!]}` : ''}.`);
 if (item.count > outcomes.length) notes.push(`Judged on ${n(outcomes.length, 'event')} of ${item.count.toLocaleString('en')}.`);
 if (notes.length) row.note = notes.join(' ');
 if (told !== undefined) row.better = sent.length ? told ? 'same' : 'new' : !told ? 'same' : earlier && shared.length ? null : 'old';
 return done;
}

/** Put what the old service did beside what the replay did. The first case is the one Spool does worst on. */
export function buildReport(history: History, result: Rehearsed, now: number): Report {
 const { cases, source, from, to } = history;
 const outcomes = cases.map((): Outcome[] => []), members = new Map<string, Set<number>>();
 for (const outcome of result.outcomes) {
  outcomes[outcome.item].push(outcome);
  if (outcome.outcome === 'accepted') members.set(outcome.issue!, (members.get(outcome.issue!) ?? new Set()).add(outcome.item));
 }
 const judged = cases.map((item, index) => judge(item, outcomes[index], result, members, cases, index, history.metricRules > 0));
 const rank = ({ item, row, issues }: Judged) => row.better === 'old' ? item.alerts ? 0 : 1 : row.better === null ? issues.length ? 2 : 3 : row.better === 'new' ? 4 : row.note || issues.length > 1 ? 5 : 6;
 judged.sort((a, b) => rank(a) - rank(b) || (b.item.alerts ?? 0) - (a.item.alerts ?? 0) || b.item.count - a.item.count);

 const comparable = judged.filter(({ item, given }) => item.kind !== 'error' || given);
 const known = comparable.filter(({ item }) => item.alerts !== undefined);
 const seen = comparable.filter(row => row.seen.length), told = known.filter(row => row.sent.length), oldTold = known.filter(({ item }) => item.alerts);
 const missed = known.filter(({ item, row }) => item.alerts && row.better === 'old');
 const sent = new Set(known.flatMap(row => row.sent)).size, oldSent = known.reduce((sum, { item }) => sum + item.alerts!, 0);
 // Joining two and splitting another leaves the same total, so the total alone would hide both.
 const regrouped = seen.filter(({ issues }) => issues.length > 1 || issues.some(issue => members.get(issue)!.size > 1)).length;
 const separate = new Set(seen.flatMap(row => row.issues)).size;
 const order = (old: number, now: number): Better => old === now ? 'same' : old > now ? 'old' : 'new';
 const measure = (label: string, old: number, now: number, better: Better): Measure => ({ label, old: old.toLocaleString('en'), new: now.toLocaleString('en'), better });
 const measures: Measure[] = [
  ...comparable.length ? [measure('Problems seen', comparable.length, seen.length, order(comparable.length, seen.length))] : [],
  ...seen.length ? [
   measure('Issues those errors became', seen.length, separate, regrouped ? null : 'same'),
   ...regrouped ? [{ label: 'Issues Spool would join or split', old: null, new: regrouped.toLocaleString('en'), better: null }] : [],
  ] : [],
  ...known.length ? [
   measure('Problems someone was told about', oldTold.length, told.length, missed.length ? 'old' : told.length >= oldTold.length ? order(oldTold.length, told.length) : null),
   measure('Alerts sent', oldSent, sent, oldSent === sent ? 'same' : sent < oldSent && !missed.length ? 'new' : null),
  ] : [],
 ];

 const without = cases.filter(({ kind, events }) => kind === 'error' && !events).length;
 const partial = cases.filter(({ events, count }) => events && events < count).length, unknown = cases.filter(({ alerts }) => alerts === undefined).length;
 const always = 'Nobody resolves or ignores an issue in a dry run. An error that came back after a fix shows no second alert, and one your team had silenced may show an alert.';
 const not_compared = [
  !history.connected && 'This project has no app key yet. Until your app sends its errors to Spool, Spool sees none of them.',
  !history.rules && 'No alert rule is on in this project, so Spool would have told nobody.',
  history.unreachable.length > 0 && (history.unreachable.length === history.rules ? 'No alert rule here has a working place to send to, so Spool would have told nobody.'
   : `${n(history.unreachable.length, 'alert rule')} had no working place to send to, so ${history.unreachable.length === 1 ? 'it' : 'they'} told nobody.`),
  history.receiving && `Spool was already receiving errors in this period. This replays the history from ${source}. It does not show what Spool really did.`,
  without > 0 && `${n(without, 'problem')} came without events, so Spool could not judge ${without === 1 ? 'it' : 'them'}.`,
  unknown > 0 && `${n(unknown, 'problem')} came without how often ${source} told someone, so ${unknown === 1 ? 'its' : 'their'} alerts are not compared.`,
  partial > 0 && `${n(partial, 'problem')} came with fewer events than ${source} counted. Alerts about how often an error happens were judged on the events given.`,
  history.metricRules > 0 && `${n(history.metricRules, 'alert rule')} on figures for the whole project ${history.metricRules === 1 ? 'was' : 'were'} not run.`,
  history.outside > 0 && `${n(history.outside, 'event or problem', 'events or problems')} outside the period ${history.outside === 1 ? 'was' : 'were'} left out.`,
 ].filter(line => typeof line === 'string').slice(0, 5);
 if (seen.length) not_compared.push(always);

 const headline = !cases.length ? `${source} recorded no problems in this period, so there is nothing to compare.`
  : !comparable.length ? `${source} recorded ${n(cases.length, 'problem')} in this period, but no events were available to replay.`
  : `Spool would have seen ${seen.length < comparable.length ? `${seen.length} of the ${comparable.length} problems` : comparable.length === 1 ? 'the one problem' : `all ${comparable.length} problems`} ${source} recorded`
   + (missed.length ? `, and told nobody about ${missed.length} that ${source} did alert on` : oldTold.length ? `, and missed none that ${source} alerted on` : '') + '.';
 return {
  basis: 'replay', period: { from: iso(from), to: iso(to) }, ran_at: iso(now), source, cases: cases.length, headline,
  measures, not_compared, all: judged.map(({ row }, index) => ({ number: index + 1, ...row })),
 };
}
