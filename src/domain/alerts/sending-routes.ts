import { auditCommit } from '../audit/context';
import { ownerBatch, type OwnerSession } from '../owner-authority';
import { sendingReason } from '../agent-door/held-words';
import { askForEach } from '../agent-door/standing-yes';
import { wakeMessages } from '../agent-door/standing-send';
import type { NativeAuthority } from '../agent-door/native-authority';

const person = (session: NativeAuthority): session is OwnerSession => session.kind !== 'agent' && session.kind !== 'reviewer';
const manages = (session: OwnerSession) => session.operator.role === 'owner' || session.membership?.role === 'admin' || session.membership?.projectRole === 'maintainer';
/** Whether rules an agent saved send by themselves, and a person's yes to it.
 * Mounted inside the authenticated, same-origin project alert router. */
export function sendingRoutes(routes: any, input: (c: any) => Promise<any>) {
 routes.get('/sending', async (c: any) => {
  const { runtimeFor, sendingRules, needsYes, sendingNote } = await import('../agent-door/standing-view'), project = c.req.param('project');
  const rows = await sendingRules(c.env, runtimeFor(c.env), project);
  // Names and addresses stay on the Agents page, for the people who may answer there.
  return c.json({ rows: rows.map(row => ({ kind: row.kind, id: row.id, name: row.name, state: row.state, code: row.code, reason: row.code && sendingReason(row.code), note: sendingNote(row), waiting: row.waiting, unsent: row.unsent, newcomers: row.newcomers.length, needs_yes: needsYes(row) })) });
 });
 routes.post('/sending/:choice{each|by-rule}', async (c: any) => {
  const session: NativeAuthority = c.get('alertSession'), project = c.req.param('project'), db = c.env.DB; await input(c);
  if (!person(session) || !manages(session)) return c.json({ code: 'forbidden', error: 'Project manager required' }, 403);
  await ownerBatch(db, session, [askForEach(db, project, c.req.param('choice') === 'each', { id: session.operator.id, name: session.operator.displayName }), auditCommit(db, 'changes()=1')]);
  await db.batch(wakeMessages(db, Date.now(), project));
  return c.json({ saved: true });
 });
 routes.post('/sending/:kind{alert|followup}/:rule', async (c: any) => {
  const session: NativeAuthority = c.get('alertSession'), body = await input(c);
  if (!person(session)) return c.json({ code: 'forbidden', error: 'A person has to answer' }, 403);
  const { sayYes } = await import('../agent-door/standing-view');
  const { status, code } = await sayYes(c.env, session, c.req.param('kind'), c.req.param('project'), c.req.param('rule'), body ?? {});
  return code ? c.json({ code, error: code.replaceAll('_', ' ') }, status) : c.json({ saved: true });
 });
}
