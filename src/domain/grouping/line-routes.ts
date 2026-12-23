import type { GroupingRoute } from '../bundle-grouping';
import { hash, type Envelope } from '../privacy';
import type { SentryEvidence } from '../sentry/evidence-types';
import { earlierBases, sentryGroupingInfo } from '../sentry/grouping';

// Up to 0.7.84 the line of every frame was part of a Sentry event's identity. An issue from then keeps its own, and
// with it its number, owner, notes and state. A route leads today's identity to that issue. It names the issue alone,
// because the old identity could hold text that someone has asked to erase. A new issue is routed to itself, so the
// search for an older one runs once for each identity.
const issueRoute = JSON.stringify(['sentry-issue-v1']);

interface Identity { basis: string; fingerprint: string; issue: string }
interface Own extends Identity { sentry: SentryEvidence; earlier: Identity[] }
const identity = async (project: string, basis: string): Promise<Identity> => {
  const fingerprint = await hash(basis);
  return { basis, fingerprint, issue: await hash(project + ':' + fingerprint) };
};
async function ownIdentity(project: string, sentry: SentryEvidence): Promise<Own> {
  const [own, ...earlier] = await Promise.all([sentryGroupingInfo(sentry).basis, ...earlierBases(sentry)].map(basis => identity(project, basis)));
  return { ...own, sentry, earlier };
}

interface Held { known: string | null; issue: string | null; fingerprint: string | null }
/** For each identity: the issue made of exactly these lines, and the issue its route names. */
const heldIdentities = async (db: D1Database, project: string, rows: Own[]): Promise<Held[]> => (await db.prepare(
  `SELECT (SELECT i.id FROM json_each(v.value,'$[1]') e CROSS JOIN issues i ON i.id=e.value ORDER BY e.key LIMIT 1) known,r.issue,i.fingerprint
   FROM json_each(?) v LEFT JOIN grouping_routes r ON r.project=? AND r.fingerprint=json_extract(v.value,'$[0]') LEFT JOIN issues i ON i.id=r.issue ORDER BY v.key`)
  .bind(JSON.stringify(rows.map(row => [row.fingerprint, row.earlier.map(before => before.issue)])), project).all<Held>()).results;

/** The same lines as a known issue stay with it, even where another issue now holds the identity without lines:
 * two known issues of one function each keep their events until their code moves. */
const destination = (own: Own, held: Held): Identity => own.earlier.find(before => before.issue === held.known)
  ?? (held.issue ? { basis: own.basis, fingerprint: held.fingerprint!, issue: held.issue } : own);

interface Earlier { id: string; fingerprint: string; state: string; count: number; first: number; last: number; payload: string | null }
const statePlace = ['open', 'acknowledged', 'resolved', 'suppressed'];
const page = 100;
/** The issue from before that this error belongs to on whatever line it now is. An issue that had stopped before
 * another began is that one's earlier line. Among the others the one people would least like to miss decides. */
async function earlierIssue(db: D1Database, project: string, own: Own, known: string | null, type: string): Promise<{ id: string; fingerprint: string } | null> {
  const found: Earlier[] = [];
  for (let after = ''; ;) {
    const { results } = await db.prepare(`SELECT i.id,i.fingerprint,i.state,i.count,i.first_seen first,i.last_seen last,e.payload FROM issues i
      LEFT JOIN events e ON e.project=i.project AND e.id=COALESCE(
       (SELECT x.id FROM events x WHERE x.project=i.project AND x.issue=i.id AND x.historical=0
         AND NOT EXISTS(SELECT 1 FROM event_grouping g WHERE g.project=x.project AND g.event=x.id AND g.occurrence=x.occurrence AND g.original_issue<>i.id)
         ORDER BY x.received DESC,x.id DESC LIMIT 1),
       (SELECT g.event FROM event_grouping g WHERE g.project=i.project AND g.original_issue=i.id LIMIT 1))
      WHERE i.project=?1 AND i.id>?2 AND i.algorithm='sentry-chain-v1' AND NOT EXISTS(SELECT 1 FROM grouping_routes r WHERE r.project=i.project AND r.issue=i.id)
       AND (i.id=?3 OR json_extract(e.payload,'$.type')=?4) ORDER BY i.id LIMIT ${page}`)
      .bind(project, after, known, type).all<Earlier>();
    for (const row of results) {
      // The arriving event itself says where its own issue is, also when retention has removed the others.
      if (row.id === known) { found.push({ ...row, last: Infinity }); continue; }
      const { sentry } = JSON.parse(row.payload!) as Envelope;
      if (!sentry || await hash(sentryGroupingInfo(sentry).basis) !== own.fingerprint) continue;
      if ((await Promise.all(earlierBases(sentry).map(hash))).includes(row.fingerprint)) found.push(row);
    }
    if (results.length < page) break;
    after = results.at(-1)!.id;
  }
  const current = found.filter(row => !found.some(other => other.first > row.last));
  return current.sort((a, b) => Number(!a.count) - Number(!b.count) || statePlace.indexOf(a.state) - statePlace.indexOf(b.state) || b.last - a.last || (a.id < b.id ? -1 : 1))[0] ?? null;
}

/** Where a Sentry event goes, with the route to write when this is the first of its identity. */
export async function captureSentryGrouping(db: D1Database, project: string, event: Envelope) {
  const own = await ownIdentity(project, event.sentry!), algorithm = 'sentry-chain-v1' as const;
  if (!own.earlier.length) return { algorithm, basis: own.basis, fingerprint: own.fingerprint, route: null };
  const [held] = await heldIdentities(db, project, [own]);
  let route: GroupingRoute | null = null;
  if (!held.issue) {
    const earlier = await earlierIssue(db, project, own, held.known, event.type);
    // An issue has one route. A known issue already routed for another text of its line needs no second one.
    if (earlier || !held.known) {
      const { id: issue, fingerprint } = earlier ?? { id: own.issue, fingerprint: own.fingerprint };
      route = { project, fingerprint: own.fingerprint, issue, basis: issueRoute };
      Object.assign(held, { issue, fingerprint });
    }
  }
  const { basis, fingerprint } = destination(own, held);
  return { algorithm, basis, fingerprint, route };
}

/** The issues these events would go to, read together: a preview covers every retained event of a project. */
export async function previewSentryGrouping(db: D1Database, project: string, events: Envelope[]): Promise<Identity[]> {
  if (!events.length) return [];
  const own = await Promise.all(events.map(event => ownIdentity(project, event.sentry!)));
  const held = await heldIdentities(db, project, own);
  return own.map((row, at) => destination(row, held[at]));
}

/** The basis under which a stored event joined its issue: that of the issue itself, or today's where a route led it there. */
export async function sentryAdmissionBasis(sentry: SentryEvidence, issue: { fingerprint: string }): Promise<string> {
  const { basis } = sentryGroupingInfo(sentry);
  for (const before of [basis, ...earlierBases(sentry)]) if (await hash(before) === issue.fingerprint) return before;
  return basis;
}

/** Whether an event with this fingerprint belongs to the issue: it is the issue's own, or a route names the issue for it. */
export const belongs = (fingerprint: string, issue: { id: string; fingerprint: string }, routes: GroupingRoute[]) =>
  fingerprint === issue.fingerprint || routes.some(route => route.issue === issue.id && route.fingerprint === fingerprint && route.basis === issueRoute);

export const validLineRoute = (route: GroupingRoute) => route.basis === issueRoute && /^[a-f0-9]{64}$/.test(route.fingerprint);
