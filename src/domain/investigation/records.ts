import { resolveMembership } from '../members/resolver';
import { Hono } from 'hono';
import { requestAuthority as ownerSession } from '../agent-door/native-authority';
import { agentAuthority } from '../agent-door/context';
import { retainedOccurrence } from './reference';
import { agentProject } from '../agent-access';
import { hash, scrub } from '../privacy';
import { eventQuery } from './query';
import { ensureReleaseOrderKeys } from '../releases/order';
const routes = new Hono<any>();
const paths = ['/:project/occurrences', '/:project/issues/:issue/occurrences', '/:project/feedback-reports'];
for (const path of paths) routes.use(path, async (c, next) => {
 c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff');
 const project = c.req.param('project'), grant = await agentProject(c.req.raw, c.env.DB);
 if (grant !== project && !await ownerSession(c.req.raw,c.env,resolveMembership)) return c.json({ error: 'Sign in required' }, 401);
 if (grant && grant !== project) return c.json({ error: 'Sign in required' }, 401);
 if (!await c.env.DB.prepare('SELECT 1 FROM projects WHERE id=?').bind(project).first()) return c.json({ error: 'Project not found' }, 404);
 await next();
});
// The packet shows an agent these same stored steps and frames, but only for the ten newest events.
// Here they tell apart occurrences on a busy issue. Reported file and function are not source-mapped.
function agentRow({ fn, file, crumbs, ...row }: any) {
 return { ...row, type: scrub(row.type), message: scrub(row.message), function: scrub(fn ?? ''), file: scrub(file ?? ''),
  steps: (JSON.parse(crumbs ?? '[]') as string[]).slice(-5).map(step => scrub(step).slice(0, 200)) };
}
async function records(c: any, feedback: boolean) {
 const project = c.req.param('project'), issue = c.req.param('issue') ?? c.req.query('issue') ?? null;
 const q = c.req.query('q') ?? '', order = c.req.query('order') ?? 'newest';
 if (!['oldest', 'newest'].includes(order)) throw new Error('Record order must be oldest or newest');
 if (feedback && q) throw new Error('Feedback reports do not support an event query');
 const agent = !!agentAuthority(c.req.raw), query = eventQuery(q, agent);
 // The agent door names a receipt window and release directly. Read them back in `filters`.
 const window = feedback || !agent ? {} : Object.fromEntries(['release', 'from', 'to'].flatMap(key => c.req.query(key) === undefined ? [] : [[key, key === 'release' ? c.req.query(key) : Number(c.req.query(key))]])) as { release?: string; from?: number; to?: number };
 if (window.from !== undefined && window.to !== undefined && window.from >= window.to) throw new Error('from must precede to');
 const clauses = [window.release !== undefined && 'e.release=?', window.from !== undefined && 'e.received>=?', window.to !== undefined && 'e.received<?'].filter(Boolean).map(sql => ` AND ${sql}`).join('');
 const windowArgs = [window.release, window.from, window.to].filter(value => value !== undefined);
 if (query.usesLatest) await ensureReleaseOrderKeys(c.env.DB, project);
 if (issue && !await c.env.DB.prepare('SELECT 1 FROM issues WHERE project=? AND id=?').bind(project, issue).first()) return c.json({ error: 'Issue not found' }, 404);
 const signature = await hash(JSON.stringify([feedback ? 'feedback-v1' : 'occurrences-v1', project, issue, q, order, window]));
 let cursor: { signature: string; received: number; id: string } | null = null;
 if (c.req.query('cursor')) {
  try { cursor = JSON.parse(atob(c.req.query('cursor'))); } catch { throw new Error('Invalid record cursor'); }
  if (cursor?.signature !== signature || !Number.isSafeInteger(cursor.received) || cursor.received < 0 || typeof cursor.id !== 'string' || cursor.id.length > 150) throw new Error('Record cursor belongs to another query');
 }
 const table = feedback ? 'f' : 'e', direction = order === 'oldest' ? 'ASC' : 'DESC', comparison = order === 'oldest' ? '>' : '<';
 const from = feedback ? 'feedback f LEFT JOIN events e ON e.project=f.project AND e.id=f.event_id AND e.occurrence=f.occurrence' : 'events e';
 const where = `${table}.project=?${issue ? ' AND e.issue=?' : ''}${feedback ? '' : ` AND (${query.sql})${clauses}`}`;
 const args = [project, ...issue ? [issue] : [], ...feedback ? [] : [...query.args, ...windowArgs]];
 const columns = feedback ? 'f.id,f.message,f.received,f.event_id,f.occurrence,e.issue' : "e.id,e.occurrence,e.issue,e.received,json_extract(e.payload,'$.sentry.reportedAt') reportedAt,e.release,e.build,e.environment,json_extract(e.payload,'$.type') type,json_extract(e.payload,'$.message') message" + (agent ? ",json_extract(e.payload,'$.frames[0].function') fn,json_extract(e.payload,'$.frames[0].file') file,json_extract(e.payload,'$.breadcrumbs') crumbs" : '');
 const [page, total] = await Promise.all([
  c.env.DB.prepare(`SELECT ${columns} FROM ${from} WHERE ${where}${cursor ? ` AND (${table}.received,${table}.id)${comparison}(?,?)` : ''} ORDER BY ${table}.received ${direction},${table}.id ${direction} LIMIT 26`).bind(...args, ...cursor ? [cursor.received, cursor.id] : []).all(),
  c.env.DB.prepare(`SELECT COUNT(*) total FROM ${from} WHERE ${where}`).bind(...args).first(),
 ]);
 const rows = page.results.slice(0, 25).map((row: any) => feedback ? {
  id: row.id, message: scrub(row.message), received: row.received, eventId: row.event_id, issueId: row.issue ?? null,
  association: row.occurrence ? 'attached' : row.event_id ? 'event_unavailable' : 'standalone',
 } : agent ? agentRow(row) : { ...row, type: scrub(row.type), message: scrub(row.message) });
 const last = page.results[24];
 return c.json({ version: 1, project, rows, total: total.total, next: page.results.length > 25 ? btoa(JSON.stringify({ signature, received: last.received, id: last.id })) : null,
  bounds: { pageSize: 25 }, order, ...agent && !feedback ? { filters: { issue, q, ...window } } : {}, coverage: feedback ? 'Retained scrubbed descriptions and exact-occurrence association only; withdrawn reports are absent.' : 'Retained occurrence metadata only; source, local variables, user identity and attachments are excluded. Cursors observe current retained data.' });
}
routes.get('/:project/occurrences', async c => {
 // Only the dedicated tool selects the exact projection. Never fall back to a list or text query.
 if (agentAuthority(c.req.raw)?.operation.tool !== 'spool.occurrences.read') return records(c, false);
 const eventId = c.req.query('eventId');
 const match = eventId && await retainedOccurrence(c.env.DB, c.req.param('project'), eventId);
 return match ? c.json(match) : c.json({ error: 'Occurrence not found' }, 404);
});
routes.get('/:project/issues/:issue/occurrences', c => records(c, false));
routes.get('/:project/feedback-reports', c => records(c, true));
export default routes;
