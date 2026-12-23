import type { SpoolConsole } from '../../server-console';
import type { AlertEnvironment } from '../alerts/types';
import { identity } from '../privacy';
import { jsonBody, ownerProjectRouter, ownerWrites } from '../owner-router';
import { portions, readHistory, readSeed, type History } from './history';
import type { Rehearsal } from './rehearsal';
import { buildReport, type Report, type Told } from './report';

type Bindings = AlertEnvironment & { DB: D1Database; AUTH_ORIGIN: string; CONSOLE: DurableObjectNamespace<SpoolConsole> };

/** Replay the history through live admission, in a scratch store of its own.
 * This company's database is only read. */
async function replay(env: Bindings, project: string, history: History) {
 const run: Rehearsal = { project, origin: env.AUTH_ORIGIN, from: history.from, to: history.to };
 const scratch = env.CONSOLE.get(env.CONSOLE.newUniqueId());
 try {
  await scratch.openRehearsal(run, await readSeed(env.DB, project, history.unreachable));
  for await (const events of portions(env.DB, project, history.events)) await scratch.rehearse(run, events);
  return await scratch.finishRehearsal(run);
 } finally { await scratch.discardRehearsal(); }
}

// The document an owner sees takes one short line for each of these.
const line = (text: string, limit: number) => { const said = text.trim().replace(/\s+/g, ' '); return said.length > limit ? said.slice(0, limit - 1) + '…' : said; };
const pageOf = (env: Bindings, project: string, id: string) => `${env.AUTH_ORIGIN}/projects/${encodeURIComponent(project)}/dry-runs/${id}`;

export const dryRunRoutes = ownerProjectRouter();
dryRunRoutes.post('/', async c => {
 const env = c.env as unknown as Bindings, project = c.req.param('project')!, db = env.DB;
 const history = await readHistory(env, project, await jsonBody(c.req.raw, 1048576));
 const result = history.events.length ? await replay(env, project, history) : { outcomes: [], alerts: [], unrouted: [], decisions: [], reopened: [], joinings: null };
 const id = crypto.randomUUID(), now = Date.now(), report = buildReport(history, result, now);
 // The page is the only thing kept, and only the latest ten.
 await ownerWrites(c, [
  db.prepare('INSERT INTO dry_runs(id,project,created,report) VALUES(?,?,?,?)').bind(id, project, now, JSON.stringify(report)),
  db.prepare('DELETE FROM dry_runs WHERE project=?1 AND id NOT IN (SELECT id FROM dry_runs WHERE project=?1 ORDER BY created DESC,id DESC LIMIT 10)').bind(project),
 ]);
 const { all, source, ...answer } = report, url = pageOf(env, project, id);
 const told = (alerts: Told[] = []) => alerts.length ? { alerts: alerts.slice(0, 5).map(({ at, why, to }) => ({ at, why, to: to.slice(0, 5) })) } : {};
 const examples = all.slice(0, 12).map(({ ref, at, title, old, new: spool, better, with: shared, alerts, note, number }) => ({ ...ref ? { case: ref } : {}, at, title: line(title, 160), old: line(old, 240), new: line(spool, 240), better, ...shared?.length ? { with: shared } : {}, ...told(alerts), ...note ? { note: line(note, 480) } : {}, url: `${url}#case-${number}` }));
 // The rest in short, so an agent can answer for a case that is not among the worst.
 const others = all.slice(12, 112).map(({ ref, title, new: spool, better, with: shared, alerts, number }) => ({ number, ...ref ? { case: ref } : { title: line(title, 80) }, new: line(spool, 160), better, ...shared?.length ? { with: shared } : {}, ...told(alerts) }));
 const { joinings } = result, unjoined = joinings?.cases.filter(found => !found.rule) ?? [], nameOf = (item: number) => history.cases[item].ref ?? line(history.cases[item].title, 80);
 // Ready for the grouping tools: preview these rules on the stored errors, save them, and run this again.
 const grouping_rules = joinings && {
  split: joinings.cases.length, joined: joinings.cases.length - unjoined.length, issues_now: joinings.now, issues_after: joinings.after,
  ...unjoined.length < joinings.cases.length ? { revision: joinings.revision, policy: joinings.policy } : {},
  ...unjoined.length ? { not_joined: unjoined.slice(0, 50).map(({ item, why, like }) => ({ case: nameOf(item), why, ...like === undefined ? {} : { like: nameOf(like) } })) } : {},
 };
 return c.json({ id, ...answer, ...grouping_rules ? { grouping_rules } : {}, examples, ...others.length ? { others } : {}, ...all.length > 112 ? { unlisted: all.length - 112 } : {}, url }, 201);
});
dryRunRoutes.get('/:id', async c => {
 const row = await c.env.DB.prepare('SELECT report FROM dry_runs WHERE project=? AND id=?').bind(c.req.param('project')!, identity(c.req.param('id'), 'id')).first<{ report: string }>();
 return row ? c.json(JSON.parse(row.report) as Report) : c.json({ error: 'Dry run not found' }, 404);
});
