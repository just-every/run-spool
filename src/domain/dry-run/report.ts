import { minuteBudget } from '../capture-reserve';
import { defaultOnFilters, filterLabels, type FilterId } from '../filters/types';
import type { Frequency, History, OldCase } from './history';
import type { Outcome, Rehearsed, RehearsedAlert } from './rehearsal';

export type Better = 'old' | 'new' | 'same' | null;
export type Told = { at: string; why: string; to: string[] };
export type Compared = { number: number; ref?: string; title: string; kind: string; at: string; old: string; new: string; better: Better; with?: string[]; alerts?: Told[]; note?: string; link?: string };
export type Measure = { label: string; old: string | null; new: string; better: Better };
export type Report = {
 basis: 'replay'; period: { from: string; to: string }; ran_at: string; source: string; cases: number; headline: string;
 measures: Measure[]; not_compared: string[]; all: Compared[];
};

const n = (count: number, one: string, many = one + 's') => `${count.toLocaleString('en')} ${count === 1 ? one : many}`;
const times = (count: number) => count === 1 ? 'once' : count === 2 ? 'twice' : `${count.toLocaleString('en')} times`;
const iso = (time: number) => new Date(time).toISOString();
const moment = (time: number) => iso(time).slice(0, 16).replace('T', ' ') + ' UTC';
const minutes = (span: number) => n(Math.round(span / 60000), 'minute');
const unseen: Record<string, string> = {
 check: 'Spool would tell nobody. It does not watch checks or scheduled jobs. Uptime does, once each one is set up there.',
 performance: 'Spool would not see this. It opens issues for errors, not for slow pages or requests.',
 unconnected: 'Spool would not see this. What recorded it does not send its errors to this project.',
 other: 'Spool would not see this. It opens issues for errors only.',
};
const refusals: Record<string, string> = {
 minute_budget: 'too many events arrived in the same minute',
 missing_release_register_required: 'your release rule needs a registered release, and these events name none',
 unregistered_release_or_build: 'your release rule needs a registered release, and theirs is not registered',
};
/** Why an event was not kept. A refused website comes with its address. */
function refusal(reason: string | null) {
 const [code, site] = (reason ?? '').split(' ');
 return site ? `it came from ${site}, and this project does not accept errors from that website` : refusals[code];
}
const reasons: Record<string, string> = { new_issue: 'new error', regression: 'came back after it was resolved', reactivation: 'came back after it was reopened' };

// Quiet hours send an alert on when they end.
const heard = (alert: RehearsedAlert) => alert.held ?? alert.at;

type Judged = { item: OldCase; given: number; seen: Outcome[]; issues: string[]; sent: RehearsedAlert[]; missed: number; row: Omit<Compared, 'number'> };

/** Each old alert beside the nearest alert of Spool's that could be about the same moment. */
function pair(old: number[], sent: RehearsedAlert[], reach: number) {
 const left = [...sent];
 return old.map(at => {
  const near = left.filter(alert => Math.abs(alert.at - at) <= reach).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
  if (near) left.splice(left.indexOf(near), 1);
  return { at, alert: near };
 });
}

const total = (events: Outcome[]) => events.reduce((sum, event) => sum + event.times, 0);
const minuteOf = (time: number) => Math.floor(time / 60000);
const limit = ({ name, metric, threshold, windowMs }: Frequency) => `“${name}” (${metric === 'users' ? `more than ${n(threshold, 'person', 'people')}` : `${threshold.toLocaleString('en')} or more`} in ${minutes(windowMs)})`;
/** The most events any stretch of this length held, wherever it began. */
function fullest(events: Outcome[], span: number) {
 let most = 0;
 for (let start = 0, end = 0, held = 0; end < events.length; end++) {
  held += events[end].times;
  while (events[end].at - events[start].at >= span) held -= events[start++].times;
  most = Math.max(most, held);
 }
 return most;
}

function judge(item: OldCase, replayed: Outcome[], result: Rehearsed, members: Map<string, Set<number>>, crowded: Set<number>, index: number, history: History): Judged {
 const { cases, source } = history;
 // An event id Spool already holds is the same event again, so nothing was lost.
 const again = ({ outcome }: Outcome) => outcome === 'duplicate' || outcome === 'conflict', repeated = total(replayed.filter(again)), outcomes = replayed.filter(event => !again(event));
 const seen = outcomes.filter(event => event.outcome === 'accepted'), issues = [...new Set(seen.map(event => event.issue!))];
 // An issue alert names the event that caused it. A frequency alert covers the events in its window.
 const raised = result.alerts.filter(alert => alert.event ? seen.some(event => event.event === alert.event)
  : seen.some(event => event.issue === alert.issue && event.at >= alert.start! && event.at < alert.at));
 const sent = raised.toSorted((a, b) => heard(a) - heard(b)), held = sent.filter(alert => alert.held);
 const told = item.alerts, counted = item.kind === 'error' ? n(item.count, 'event') : `Recorded ${times(item.count)}`;
 const row: Judged['row'] = {
  ref: item.ref, title: item.title, kind: item.kind, at: iso(item.at), link: item.link, better: null, new: '',
  old: `${counted}, ${told === undefined ? 'alerts unknown' : told ? `told someone ${times(told)}` : 'told nobody'}${item.toldAt?.length ? `${told! > 1 ? ', first' : ''} at ${moment(item.toldAt[0])}` : ''}.`,
 };
 const given = total(outcomes), done = { item, given, seen, issues, sent, missed: 0, row };
 if (item.kind === 'performance' && history.metricRules > 0) return Object.assign(done, { row: { ...row, new: 'Not judged. An alert rule here watches figures for the whole project, and a dry run does not run it.' } });
 if (item.kind === 'check' && [item.ref, item.title].some(name => name && history.forwarded.includes(name.toLowerCase()))) return Object.assign(done, { row: { ...row, new: 'Not judged. Spool passes this job’s check-ins on to Uptime, which watches its schedule. Check there whom it tells.' } });
 if (item.kind !== 'error') return Object.assign(done, { row: { ...row, new: unseen[item.kind], better: 'old' as const } });
 if (!outcomes.length && repeated) return Object.assign(done, { given: repeated, row: { ...row, new: 'Nothing new. Its events have ids that came earlier in this history, and Spool keeps an id once.' } });
 if (!outcomes.length) return Object.assign(done, { row: { ...row, new: 'Not judged. None of its events were available to replay.' } });
 if (!seen.length) {
  const filters = outcomes.every(event => event.outcome === 'filtered') && [...new Set(outcomes.flatMap(event => event.reason!.split(' ') as FilterId[]))];
  // The filters every project starts with leave out what is not the team's own fault. The others are the owner's choice.
  const better = !filters ? 'old' : !filters.some(id => defaultOnFilters.includes(id)) || told === undefined ? null : told ? 'new' : 'same';
  return Object.assign(done, { row: { ...row, better: better as Better,
   new: filters ? `Left out by this project’s filter “${filters.map(id => filterLabels[id]).join('”, “')}”. No issue and no alert.` : `Not kept: ${refusal(outcomes[0].reason) ?? 'Spool could not read its events'}.` } });
 }
 const shared = [...new Set(issues.flatMap(issue => [...members.get(issue)!]))].filter(other => other !== index);
 const earlier = result.alerts.find(alert => issues.includes(alert.issue));
 const kept = issues.length > 1 ? `Split into ${n(issues.length, 'issue')}` : shared.length ? `One issue, shared with ${n(shared.length, 'other problem')} here` : 'One issue';
 row.new = `${kept}. ${sent.length ? `Told someone ${times(sent.length)}${sent.length > 1 ? ', first' : ''} at ${moment(heard(sent[0]))}.` : 'No alert.'}`;
 if (sent.length) row.alerts = sent.map(alert => ({ at: iso(heard(alert)), to: alert.rules.map(rule => history.destinations[rule] ?? 'a place this project sends to'),
  why: reasons[alert.kind] ?? `reached the limit of an alert rule in the ${minutes(alert.at - alert.start!)} before` }));

 const lost = outcomes.filter(event => event.outcome !== 'accepted' && event.outcome !== 'filtered');
 // One place in the code under two issues: only the line number is different.
 const moved = issues.length > 1 && new Set(seen.map(event => event.place)).size === 1;
 const matched = item.toldAt && pair(item.toldAt, sent, history.reach);
 const missed = matched ? matched.filter(({ alert }) => !alert).length : Math.max(0, (told ?? 0) - sent.length);
 const late = Math.max(0, ...matched?.flatMap(({ at, alert }) => alert ? [heard(alert) - at] : []) ?? []), waits = sent.some(alert => alert.start !== null);
 const first = seen.reduce((a, b) => b.at < a.at ? b : a), later = seen.find(event => event.environment !== first.environment || event.level !== first.level);
 // A rule about how often needs every event and its time. A few of them prove only that it could have gone off.
 const partial = item.count - repeated > given, possible = waits ? [] : history.frequency.filter(({ metric, threshold }) => metric === 'count' ? item.count >= threshold : metric !== 'users' || item.count > threshold);
 const untold = partial ? possible : [];
 // The app dropped the rest, so Spool's limit stays quiet about an error that may well have passed it.
 const hidden = item.sampled && !waits ? history.frequency.find(({ metric, threshold }) => metric === 'count' && item.count < threshold && item.count / item.sampled! >= threshold) : undefined;
 const straddled = partial || waits ? undefined : history.frequency.find(({ metric, threshold, windowMs }) => metric === 'count' && fullest(seen, windowMs) >= threshold);
 // Spool keeps room in a full minute for errors it has not seen, so only a known one is in doubt.
 const besideFlood = !partial && !lost.length && seen.some(event => crowded.has(minuteOf(event.at)) && result.outcomes.find(other => other.issue === event.issue) !== event);
 const decisions = result.decisions.filter(({ item }) => item === index), unmade = decisions.filter(({ applied }) => !applied);
 const quiet = result.reopened.filter(({ issue, at }) => issues.includes(issue) && !raised.some(alert => alert.at >= at));
 const resolved = decisions.findLast(({ action, applied }) => applied && /^resolve_in/.test(action));
 const unheard = resolved && seen.some(event => event.at > resolved.at) && !raised.some(alert => alert.at > resolved.at);
 const pressed = decisions.some(({ action, applied, at }) => applied && action === 'resolve' && sent.some(alert => alert.kind === 'regression' && alert.at > at));
 if (shared.length) row.with = shared.flatMap(other => cases[other].ref ?? []).slice(0, 20);

 const notes: string[] = [];
 if (shared.length) notes.push(`Same issue as ${shared.slice(0, 2).map(other => `“${cases[other].title.slice(0, 50)}”`).join(', ')}${shared.length > 2 ? ` and ${shared.length - 2} more` : ''}.`);
 if (moved) notes.push(`Only a line number moved, in code without a function name. Spool takes that for a new error${sent.length > 1 ? ' and announces it again' : ''}.`);
 else if (issues.length > 1) notes.push(`${source} kept these events as one problem. Spool groups by where in the code it happened.`);
 const joined = result.joinings?.cases.find(found => found.item === index);
 if (joined) notes.push(joined.rule ? 'A grouping rule can join them.' : `No grouping rule is proposed: ${joined.why}${joined.like === undefined ? '' : ` (“${cases[joined.like].title.slice(0, 50)}”)`}.`);
 if (seen.every(event => !event.framed)) notes.push('No stack came with it, so Spool groups it by its message alone. Two faults with the same message look like one.');
 if (told && missed) notes.push(`${source} told someone ${n(missed, 'time')} when Spool would not have.`);
 else if (told && sent.length > told) notes.push(`Spool would have told someone ${n(sent.length - told, 'more time')} than ${source}.`);
 if (late > 60000) notes.push(`Spool would have said so ${minutes(late)} later than ${source}.`);
 else if (waits) notes.push('An alert about how often something happens goes out when its window ends, not when the limit is passed.');
 for (const { at } of quiet) notes.push(`Its archive ended at ${moment(at)}. Spool put it back on the list of open issues and told nobody.`);
 if (unheard) notes.push('It came back after your team resolved it, and Spool told nobody: for an issue resolved in a release it waits for a later one.');
 if (pressed) notes.push('The alert about its return counts on someone pressing Resolve in Spool. If a script or agent resolves it without saying how, a return in the same release tells nobody.');
 if (unmade.length) notes.push(`Your team had ${unmade.some(({ action }) => action.startsWith('archive')) ? 'silenced' : 'dealt with'} it before the first event given here. Spool starts without that, unless an import brings it.`);
 if (missed) for (const { kind, at } of result.unrouted.filter(alert => seen.some(event => event.event === alert.event)).slice(0, 2)) notes.push(`Spool marked it “${reasons[kind] ?? kind}” at ${moment(at)}, but no alert rule here passes that on.`);
 if (held.length) notes.push(held.length === 1 ? `Quiet hours held the alert raised at ${moment(held[0].at)} until ${moment(held[0].held!)}.` : `Quiet hours held ${n(held.length, 'alert')} until they ended.`);
 if (!sent.length && !shared.length && issues.length === 1 && later) notes.push(`Spool decides once whether an issue is new, at its first event (${first.environment}, ${first.level}). The later ones (${later.environment}, ${later.level}) told nobody.`);
 if (!sent.length && earlier && shared.length) notes.push(`Spool told someone about that issue at ${moment(heard(earlier))}.`);
 if (lost.length) notes.push(`${total(lost).toLocaleString('en')} of ${n(given, 'event')} not kept${refusal(lost[0].reason) ? `: ${refusal(lost[0].reason)}` : ''}.`);
 if (repeated) notes.push(`${n(repeated, 'event')} came with an id that was here already. Spool keeps an id once.`);
 if (straddled) notes.push(`Spool counts in fixed windows of ${minutes(straddled.windowMs)}. These events fell across two of them, so neither reached ${limit(straddled)}.`);
 if (item.sampled) notes.push(`The app sent about ${Math.round(item.sampled * 100)}% of its events, so this happened about ${Math.round(item.count / item.sampled).toLocaleString('en')} times. ${hidden ? `Spool counts only the events it receives, so ${limit(hidden)} stays quiet though the error may have passed that limit.` : 'A limit in Spool counts only the events it receives.'}`);
 if (partial) notes.push(`Judged on ${n(given, 'event')} of ${item.count.toLocaleString('en')}.`);
 if (untold.length) notes.push(`Whether ${untold.map(limit).join(' or ')} would have gone off cannot be known without the times of the others.`);
 if (besideFlood) notes.push('It came in the same minute as a flood of other errors, of which only a few were given. Spool refuses known errors in a minute that is over its limit, so it may have lost this one.');
 if (notes.length) row.note = notes.join(' ');

 if (moved || lost.length) row.better = 'old';
 else if (told === undefined || untold.length || hidden || besideFlood) row.better = null;
 else if (missed) row.better = partial || earlier && shared.length ? null : 'old';
 else if (late > 60000) row.better = 'old';
 // More alerts may be news or noise, and so may a split. Only the owner can say.
 else if (issues.length > 1 || told && sent.length > told || (waits || told && held.length) && !matched || sent.length > told && unmade.length) row.better = null;
 else row.better = sent.length > told ? 'new' : 'same';
 return Object.assign(done, { missed });
}

/** Problems Spool joins stand or fall together: if joining them silenced one, none of them came out the same. */
function rankJoined(judged: Judged[], source: string) {
 for (const issue of new Set(judged.flatMap(({ issues }) => issues))) {
  const group = judged.filter(({ issues }) => issues.includes(issue));
  if (group.length < 2 || !group.some(row => row.missed)) continue;
  // Errors on one line of a built file are told apart by their column, which Spool leaves out.
  const apart = new Set(group.map(({ seen }) => seen[0].column)).size > 1;
  for (const { row } of group) {
   if (apart) { row.better = 'old'; row.note = `${row.note} They come from different columns of one line, which Spool does not look at, so they are probably different faults that ${source} kept apart.`; }
   else if (row.better === 'same' || row.better === 'new') row.better = null;
  }
 }
}

/** Put what the old service did beside what the replay did. The first case is the one Spool does worst on. */
export function buildReport(history: History, result: Rehearsed, now: number): Report {
 const { cases, source, from, to } = history;
 const outcomes = cases.map((): Outcome[] => []), members = new Map<string, Set<number>>();
 for (const outcome of result.outcomes) {
  outcomes[outcome.item].push(outcome);
  if (outcome.outcome === 'accepted') members.set(outcome.issue!, (members.get(outcome.issue!) ?? new Set()).add(outcome.item));
 }
 // A minute that held a flood, of which only a few events came along.
 const crowded = new Set(cases.flatMap((item, index) => item.count - total(outcomes[index]) >= minuteBudget ? outcomes[index].map(event => minuteOf(event.at)) : []));
 const judged = cases.map((item, index) => judge(item, outcomes[index], result, members, crowded, index, history));
 rankJoined(judged, source);
 // Worst first: an alert the old service sent and Spool did not, then one Spool sent later or for less.
 const rank = ({ item, row, issues, sent }: Judged) => row.better === 'old' ? item.alerts ? sent.length ? 1 : 0 : 2 : row.better === null ? issues.length ? 3 : 4 : row.better === 'new' ? 5 : row.note || issues.length > 1 ? 6 : 7;
 judged.sort((a, b) => rank(a) - rank(b) || (b.item.alerts ?? 0) - (a.item.alerts ?? 0) || b.item.count - a.item.count);

 const comparable = judged.filter(({ item, given, row }) => item.kind === 'error' ? given : row.better);
 const known = comparable.filter(({ item }) => item.alerts !== undefined);
 const seen = comparable.filter(row => row.seen.length), told = known.filter(row => row.sent.length), oldTold = known.filter(({ item }) => item.alerts);
 const silent = known.filter(({ item, row, sent }) => item.alerts && row.better === 'old' && !sent.length);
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
   ...result.joinings?.cases.some(({ rule }) => rule) ? [{ label: 'Issues with the proposed grouping rules', old: null, new: result.joinings.after.toLocaleString('en'), better: null }] : [],
  ] : [],
  ...known.length ? [
   measure('Problems someone was told about', oldTold.length, told.length, silent.length ? 'old' : told.length >= oldTold.length ? order(oldTold.length, told.length) : null),
   // Fewer alerts are not better by themselves, and equal totals can be about different things.
   measure('Alerts sent', oldSent, sent, known.every(({ row }) => row.better === 'same') ? 'same' : null),
  ] : [],
 ];

 const without = cases.filter(({ kind, events }) => kind === 'error' && !events).length;
 const partial = cases.filter(({ events, count }) => events && events < count).length, unknown = cases.filter(({ alerts }) => alerts === undefined).length;
 const pageless = cases.filter(item => item.pageless).length, mapped = cases.filter(item => item.mapped).length;
 const always = result.decisions.length ? 'Where a problem came without what your team decided about it, nobody resolved or archived it here: if it came back after a fix, no second alert shows.'
  : 'What your team resolved or archived did not come with this history. An error that came back after a fix shows no second alert, and one your team had silenced may show an alert.';
 const not_compared = [
  !history.connected && 'This project has no app key yet. Until your app sends its errors to Spool, Spool sees none of them.',
  !history.rules && 'No alert rule is on in this project, so Spool would have told nobody.',
  history.unreachable.length > 0 && (history.unreachable.length === history.rules ? 'No alert rule here has a working place to send to, so Spool would have told nobody.'
   : `${n(history.unreachable.length, 'alert rule')} had no working place to send to, so ${history.unreachable.length === 1 ? 'it' : 'they'} told nobody.`),
  judged.some(({ item, row }) => item.kind === 'check' && row.better) && 'Spool raises no alert when a check fails or a scheduled job does not run. Set each one up in Uptime, and whom it tells, before you switch.',
  history.receiving && `Spool was already receiving errors in this period. This replays the history from ${source}. It does not show what Spool really did.`,
  without > 0 && `${n(without, 'problem')} came without events, so Spool could not judge ${without === 1 ? 'it' : 'them'}.`,
  unknown > 0 && `${n(unknown, 'problem')} came without how often ${source} told someone, so ${unknown === 1 ? 'its' : 'their'} alerts are not compared.`,
  partial > 0 && `${n(partial, 'problem')} came with fewer events than ${source} counted. What Spool would have done with the others is not known.`,
  pageless > 0 && `${n(pageless, 'problem')} came from a browser without saying on which website. Spool refuses errors from a website this project does not list, and leaves out known crawlers. Neither was checked for ${pageless === 1 ? 'it' : 'them'}.`,
  mapped > 0 && `${n(mapped, 'browser problem')} came with source file names. If your built site sends other names, Spool groups by those: it does not use source maps to group.`,
  history.keyLimits && 'An app key here has its own limit on events. The replay did not apply it, so Spool may keep fewer events than this shows.',
  history.metricRules > 0 && `${n(history.metricRules, 'alert rule')} on figures for the whole project ${history.metricRules === 1 ? 'was' : 'were'} not run.`,
  history.outside > 0 && `${n(history.outside, 'event or problem', 'events or problems')} outside the period ${history.outside === 1 ? 'was' : 'were'} left out.`,
  result.alerts.length > 0 && 'An alert counts as sent once a rule passes it on. History cannot show whether the mail server or chat service took it that day.',
  result.decisions.some(({ action, applied }) => applied && action === 'resolve') && 'Issues were resolved here as Spool’s Resolve button does it, until they are seen again. A script or agent that resolves without saying so resolves in the current release, and then a return in that same release tells nobody.',
  seen.length > 0 && always,
 ].filter(line => typeof line === 'string');

 const ranked = (better: Better) => comparable.filter(({ row }) => row.better === better).length;
 const verdicts = [ranked('old') && `${source} did better on ${ranked('old')}`, ranked('new') && `Spool did better on ${ranked('new')}`,
  ranked('same') && `${ranked('same')} came out the same`, ranked(null) && `${ranked(null)} cannot be ranked`].filter(Boolean).join(', ');
 const headline = !cases.length ? `${source} recorded no problems in this period, so there is nothing to compare.`
  : !comparable.length ? `${source} recorded ${n(cases.length, 'problem')} in this period, but a replay could judge none of them.`
  : `Spool would have seen ${seen.length < comparable.length ? `${seen.length} of the ${comparable.length} problems` : comparable.length === 1 ? 'the one problem' : `all ${comparable.length} problems`} ${source} recorded`
   + (silent.length ? `, and told nobody about ${silent.length} that ${source} did alert on` : '') + `. ${verdicts}.`;
 return {
  basis: 'replay', period: { from: iso(from), to: iso(to) }, ran_at: iso(now), source, cases: cases.length, headline,
  measures, not_compared, all: judged.map(({ row }, index) => ({ number: index + 1, ...row })),
 };
}
