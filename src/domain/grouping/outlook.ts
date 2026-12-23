import { bundleBasis } from '../bundle-grouping';
import { canonical, hash, type Envelope } from '../privacy';
import { readGroupingPolicy } from './policy';
import type { GroupingPolicy, GroupingSnapshot } from './rules';

/** What a set of grouping rules would do to the events a project holds. */
export interface Outlook {
 revision: number; events: number; before: number; after: number;
 /** Problems that would come together, and problems that would fall apart. */
 joined: number; split: number; examples: { text: string; issues: string[] }[]; checkedAt: number;
}
export interface HeldEvent { issue: string; event: Envelope }

/** The basis this event would group by if it arrived under these rules. */
const basisWith = (event: Envelope, grouping: GroupingSnapshot) =>
 bundleBasis(event.sentry ? { ...event, sentry: { ...event.sentry, grouping } } : { ...event, grouping });

/** Puts events into problems the way intake would, were they to arrive in this order. */
function sorter(policy: GroupingPolicy) {
 const snapshot = { revision: 1, policy }, problems = new Map<string, number>();
 return (event: Envelope) => {
  const basis = basisWith(event, snapshot), known = problems.get(basis) ?? problems.size;
  problems.set(basis, known);
  return known;
 };
}

const shownExamples = 5;
const n = (count: number, one: string, many = one + 's') => `${count.toLocaleString('en')} ${count === 1 ? one : many}`;
const titleOf = ({ type, message }: Envelope) => { const title = `${type}: ${message}`.replace(/\s+/g, ' ').trim(); return `“${title.length > 90 ? title.slice(0, 89) + '…' : title}”`; };
type Problem = { title: string; events: number; types: Set<string>; issues: Set<string>; others: Set<number> };

/** Compare two sets of rules on the same events. Both are applied afresh, so only the rules make the difference. */
export async function compareRules(events: AsyncIterable<HeldEvent> | Iterable<HeldEvent>, current: GroupingPolicy, next: GroupingPolicy) {
 const sort = [sorter(current), sorter(next)], sides = [new Map<number, Problem>(), new Map<number, Problem>()];
 let total = 0;
 for await (const { issue, event } of events) {
  total++;
  const places = sort.map(place => place(event));
  for (const [side, problems] of sides.entries()) {
   const problem = problems.get(places[side]) ?? { title: titleOf(event), events: 0, types: new Set(), issues: new Set(), others: new Set() };
   problem.events++; problem.types.add(event.type); problem.others.add(places[1 - side]);
   if (problem.issues.size < 5) problem.issues.add(issue);
   problems.set(places[side], problem);
  }
 }
 const [before, after] = sides, apart = [...before.values()].filter(problem => problem.others.size > 1), together = [...after.values()].filter(problem => problem.others.size > 1);
 const widest = (problems: Problem[]) => problems.sort((a, b) => b.others.size - a.others.size || b.events - a.events).slice(0, shownExamples);
 return {
  events: total, before: before.size, after: after.size,
  joined: new Set(together.flatMap(problem => [...problem.others])).size, split: apart.length,
  examples: [
   ...widest(together).map(problem => {
    const titles = [...new Set([...problem.others].map(other => before.get(other)!.title))], shown = titles.slice(0, 3), kinds = [...problem.types];
    return { issues: [...problem.issues], text: `${n(problem.others.size, 'problem')} become one (${n(problem.events, 'error')}): ${shown.join(', ')}${titles.length > shown.length ? ` and ${titles.length - shown.length} more` : ''}.`
     + (kinds.length > 1 ? ` These are different kinds of error: ${kinds.slice(0, 5).join(', ')}.` : '') };
   }),
   ...widest(apart).map(problem => ({ issues: [...problem.issues], text: `${problem.title} becomes ${n(problem.others.size, 'problem')} (${n(problem.events, 'error')}).` })),
  ],
 };
}

// Neither is grouped by. Without them a page of large events stays small.
const heldEvents = `SELECT id,issue,received,json_remove(payload,'$.breadcrumbs','$.sentry.breadcrumbs','$.sentry.contexts','$.sentry.extra','$.sentry.modules','$.sentry.threads','$.sentry.request') payload
 FROM events WHERE project=?1 AND (received,id)>(?2,?3) ORDER BY received,id LIMIT 200`;
async function* stored(db: D1Database, project: string): AsyncGenerator<HeldEvent> {
 for (let last = { received: -1, id: '' }; ;) {
  const { results } = await db.prepare(heldEvents).bind(project, last.received, last.id).all<{ id: string; issue: string; received: number; payload: string }>();
  for (const row of results) yield { issue: row.issue, event: JSON.parse(row.payload) };
  if (results.length < 200) return;
  last = results.at(-1)!;
 }
}

/** Imported history counts too: a live error like it groups by these rules from now on. */
export async function groupingOutlook(db: D1Database, project: string, policy: GroupingPolicy): Promise<Outlook> {
 const current = await readGroupingPolicy(db, project);
 return { revision: current.revision, ...await compareRules(stored(db, project), current.policy, policy), checkedAt: Date.now() };
}

/** The outcome in plain words, for the person who approves these rules and the owner's own preview. */
export function outlookLines({ events, before, after, joined, split, examples, checkedAt }: Outlook): string[] {
 if (!events) return ['No stored errors to compare. The rules apply to errors that arrive later.'];
 return [
  `If the ${n(events, 'stored error')} came in again: ${n(before, 'problem')} with today’s rules, ${after.toLocaleString('en')} with the new ones`,
  joined ? `${n(joined, 'problem')} would come together with others` : 'No problems would come together',
  split ? `${n(split, 'problem')} would be split` : 'No problem would be split',
  ...examples.map(({ text }) => text),
  `Compared at ${new Date(checkedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC. Stored problems stay as they are`,
 ];
}

// A preview is not stored. It travels with the save as text only this installation can sign, so whoever
// approves the save reads what was counted, also when more errors have arrived in the meantime.
const base64 = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const bytes = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
const signingKey = (secret: string) => crypto.subtle.importKey('raw', new TextEncoder().encode('spool-grouping-preview\0' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const subject = async (project: string, policy: GroupingPolicy) => `${project}:${await hash(canonical(policy))}`;

export async function signOutlook(secret: string, project: string, policy: GroupingPolicy, outlook: Outlook): Promise<string> {
 const body = base64(new TextEncoder().encode(JSON.stringify({ for: await subject(project, policy), outlook })));
 return `${body}.${base64(new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), new TextEncoder().encode(body))))}`;
}
/** The preview of exactly these rules against exactly this revision, or null. */
export async function readOutlook(secret: string, project: string, policy: GroupingPolicy, revision: number, token: string): Promise<Outlook | null> {
 try {
  const [body, signature] = token.split('.');
  if (!await crypto.subtle.verify('HMAC', await signingKey(secret), bytes(signature), new TextEncoder().encode(body))) return null;
  const saved = JSON.parse(new TextDecoder().decode(bytes(body))) as { for: string; outlook: Outlook };
  return saved.for === await subject(project, policy) && saved.outlook.revision === revision ? saved.outlook : null;
 } catch { return null; }
}
