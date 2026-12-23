import { compareRules, type HeldEvent } from '../grouping/outlook';
import { readGroupingPolicy } from '../grouping/policy';
import { fingerprintRule, groupingRuleLimit, parseFingerprintRules, validateGroupingPolicy, type GroupingPolicy } from '../grouping/rules';
import { scrub, type Envelope } from '../privacy';
import type { SentryEvidence } from '../sentry/evidence-types';
import { lasting } from '../sentry/lasting';

/** What became of one problem the old service kept whole and Spool split: the rule that joins it, or why none can.
 * `like` is another old problem the rule would have taken with it. */
export type Joining = { item: number; rule?: string; why?: string; like?: number };
/** `policy` is the project's own rules with the new ones after them. `now` and `after` count this history's issues. */
export type Joinings = { revision: number; policy: GroupingPolicy; now: number; after: number; cases: Joining[] };

// A language raises these by itself, with one message for faults all over the code.
const raisedByLanguage = new Set(['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'URIError', 'EvalError', 'AttributeError', 'KeyError', 'IndexError', 'NameError',
 'UnboundLocalError', 'ValueError', 'ZeroDivisionError', 'ErrorException', 'Notice', 'Warning', 'ArgumentCountError', 'DivisionByZeroError', 'NullPointerException',
 'java.lang.NullPointerException', 'ClassCastException', 'java.lang.ClassCastException', 'NoMethodError', 'NullReferenceException', 'System.NullReferenceException']);
const quoted = (text: string) => /^[\w.*]+$/.test(text) ? text : `"${text.replace(/["\\]/g, '\\$&')}"`;

/** The words all these texts begin and end with. Whole words only, so a rule never rests on half of one. */
function common(texts: string[]): string {
 const rows = [...new Set(texts.map(text => lasting.words(text)))].map(text => text.split(/\s+/).filter(Boolean)), first = rows[0];
 if (rows.length === 1) return first.join(' ');
 const shortest = Math.min(...rows.map(row => row.length));
 let start = 0, end = 0;
 while (start < shortest && rows.every(row => row[start] === first[start])) start++;
 while (end < shortest - start && rows.every(row => row.at(-1 - end) === first.at(-1 - end))) end++;
 return [...first.slice(0, start), '*', ...first.slice(first.length - end)].join(' ');
}

type Event = { item: number; sentry: SentryEvidence | undefined };
function joining(item: number, events: Event[], names: Set<string>): Joining {
 const own = events.filter(event => event.item === item).map(({ sentry }) => sentry);
 if (!own.every(sentry => sentry !== undefined)) return { item, why: 'its events did not come from a Sentry SDK' };
 const errors = own.map(sentry => sentry.exceptions.at(-1)), types = new Set(errors.map(error => error?.type ?? ''));
 if (types.size > 1) return { item, why: `it holds different kinds of error: ${[...types].map(type => type || 'a message').slice(0, 4).join(', ')}` };
 const [type] = types;
 if (raisedByLanguage.has(type)) return { item, why: `the language itself raises ${type}, so a rule on its message would take in other faults` };
 const texts = errors[0] ? errors.map(error => error?.value ?? '') : own.map(sentry => sentry.message ?? sentry.logentry?.formatted ?? sentry.logentry?.message ?? '');
 // A wildcard also stands for the line breaks and runs of spaces that a rule cannot hold.
 const words = common(texts), pattern = texts.every(text => !/\s\s|[^\S ]|^\s|\s$/.test(text)) ? words : `*${words.split(' ').join('*')}*`;
 const letters = words.replace(/\*/g, ' ').match(/\p{L}{2,}/gu) ?? [];
 if (letters.length < 2 || letters.join('').length < 8) return { item, why: 'its messages have too few words in common to tell it from other faults' };
 // A set of rules is short, so its names are too.
 const [head = '', ...rest] = letters;
 let name = head.toLowerCase().slice(0, 24);
 for (const word of rest) { if (name.length + word.length >= 24) break; name += `-${word.toLowerCase()}`; }
 for (let turn = 2, first = name; names.has(name); turn++) name = `${first}-${turn}`;
 const rule = `${type ? `error.type:${quoted(type)} ` : ''}${errors[0] ? 'error.value' : 'message'}:${quoted(pattern)} -> ${name}`;
 // An arrow in the text would end the rule early.
 if (/->/.test(type + pattern) || scrub(rule) !== rule) return { item, why: 'its message cannot be written in a rule' };
 const parsed = parseFingerprintRules(rule), other = events.find(event => event.item !== item && event.sentry && fingerprintRule(event.sentry, parsed));
 if (other) return { item, why: 'another problem says the same', like: other.item };
 return own.every(sentry => fingerprintRule(sentry, parsed)) ? { item, rule } : { item, why: 'its messages differ too much for one rule' };
}

// One short row an event is enough to try a rule on. Frames are read again, a few at a time, to count issues.
const accepted = `FROM (SELECT MIN(rowid) turn,item,issue,event FROM dry_run_outcomes WHERE outcome='accepted' GROUP BY event) o JOIN events e ON e.project=? AND e.id=o.event ORDER BY o.turn`;
const trimmed = "json_remove(e.payload,'$.breadcrumbs','$.sentry.breadcrumbs','$.sentry.contexts','$.sentry.extra','$.sentry.modules','$.sentry.threads','$.sentry.request')";

/** Rules that join what the old service had together, tried on every event of this replay.
 * Rules the project already has stay first, and so still win. */
export async function joinSplit(storage: DurableObjectStorage, db: D1Database, project: string): Promise<Joinings | null> {
 const { sql } = storage;
 const split = sql.exec<{ item: number }>("SELECT item FROM dry_run_outcomes WHERE outcome='accepted' GROUP BY item HAVING COUNT(DISTINCT issue)>1 ORDER BY COUNT(DISTINCT issue) DESC,item").toArray();
 if (!split.length) return null;
 const events: Event[] = [];
 for (const row of sql.exec<{ item: number; payload: string }>(`SELECT o.item,${trimmed} payload ${accepted}`, project)) {
  const { sentry } = JSON.parse(row.payload) as Envelope;
  events.push({ item: row.item, sentry: sentry && { ...sentry, stacktrace: undefined, exceptions: sentry.exceptions.map(error => ({ ...error, stacktrace: undefined })) } });
 }
 const current = await readGroupingPolicy(db, project), before = parseFingerprintRules(current.policy.fingerprint), cases: Joining[] = [];
 let policy = current.policy;
 for (const { item } of split) {
  const found = joining(item, events, new Set(parseFingerprintRules(policy.fingerprint).flatMap(({ values }) => values)));
  if (!found.rule) { cases.push(found); continue; }
  if (events.some(event => event.item === item && fingerprintRule(event.sentry!, before))) { cases.push({ item, why: 'a rule this project already has decides about it' }); continue; }
  const longer = { ...policy, fingerprint: [policy.fingerprint.trimEnd(), found.rule].filter(Boolean).join('\n') };
  try { policy = validateGroupingPolicy(longer); } catch { cases.push({ item, why: `one project’s rules hold ${groupingRuleLimit.toLocaleString('en')} characters, and they are full` }); continue; }
  cases.push(found);
 }
 function* replayed(): Generator<HeldEvent> {
  for (const row of sql.exec<{ issue: string; payload: string }>(`SELECT o.issue,${trimmed} payload ${accepted}`, project)) yield { issue: row.issue, event: JSON.parse(row.payload) };
 }
 const { before: now, after } = await compareRules(replayed(), current.policy, policy);
 return { revision: current.revision, policy, now, after, cases };
}
