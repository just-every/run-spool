import { createHash, randomUUID } from 'node:crypto';
import { agentRuntime } from '../../agent-door/runtime.mjs';
import { sentryDoorClient } from '../../../scripts/sentry-import.mjs';
import { exportCapture, splitBundle } from '../../../scripts/sentry-export.mjs';
import { org, projects } from '../../../scripts/fixtures/sentry-working-company/people.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
export const nativeProject = slug => 'sentry-' + digest(JSON.stringify([org.slug, slug])).slice(0, 32);
export const nativeIssue = (slug, id) => digest(JSON.stringify(['sentry', org.slug, slug, id]));

/** The built Worker, its real doors, and a count of who had to do what. */
export async function stage(build) {
  const app = await agentRuntime({ WORKSPACE_NAME: org.name, FIRST_PROJECT_ID: 'getting-started', FIRST_PROJECT_NAME: 'Getting started', FIRST_PROJECT_INGEST_SHA256: digest(randomUUID()),
    MAIL_RELAY_URL: 'https://relay.example.test/api/managed-mail/send', MAIL_RECIPIENTS: 'any' }, undefined, { mailProvider: 'rer', ...build ? { initialBuild: build } : {} });
  await app.adopt(undefined, { exp: Math.floor(Date.now() / 1000) + 3000 });
  const ledger = { importCalls: 0, toolCalls: 0, sdkPosts: 0, refusals: [], owner: [] };
  const transport = async (action, body, namespace, headers) => {
    ledger.importCalls++;
    const response = await app.request('/api/rer/import/' + action, 'POST', body, { ...headers, Cookie: '', Authorization: 'Bearer ' + await app.token({ scope: 'spool:import' }), 'X-Import-Source': namespace });
    if (!response.ok) ledger.refusals.push(`import ${action}: ${response.status} ${JSON.stringify(await response.clone().json()).slice(0, 160)}`);
    return response;
  };
  const door = sentryDoorClient({ organization: org.slug, transport });
  const tool = async (name, args = {}, scope = 'spool:evidence') => {
    ledger.toolCalls++;
    const result = await app.call(name, args, { scope });
    if (result.isError || result.error) ledger.refusals.push(`${name}: ${JSON.stringify(result.structuredContent ?? result.error ?? result.content).slice(0, 200)}`);
    return result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? 'null');
  };
  /** Only a person with the owner's session can do these. `what` is the sentence they would be asked. */
  const owner = async (what, ...request) => { if (what) ledger.owner.push(what); return app.json(...request); };
  const keys = new Map();
  async function connect() {
    for (const { slug } of projects) {
      const made = await owner(`Make an ingest key for ${slug}`, `/api/projects/${nativeProject(slug)}/keys`, 'POST', { kind: 'ingest', name: 'Live traffic' });
      keys.set(slug, made);
    }
    return keys;
  }
  const aliases = new Map();
  async function send(slug, event) {
    ledger.sdkPosts++;
    if (!aliases.has(slug)) aliases.set(slug, await app.DB.prepare('SELECT id FROM sentry_project_aliases WHERE project=?').bind(nativeProject(slug)).first('id'));
    const key = keys.get(slug), secret = key.key ?? key.token ?? key.secret;
    const body = [JSON.stringify({ event_id: event.event_id }), JSON.stringify({ type: 'event' }), JSON.stringify(event)].join('\n');
    const response = await fetch(`${app.origin}/api/${aliases.get(slug)}/envelope/?sentry_key=${secret}&sentry_version=7`, { method: 'POST', headers: { 'content-type': 'application/x-sentry-envelope' }, body });
    return { status: response.status, body: await response.json().catch(() => null) };
  }
  const rows = async (sql, ...args) => (await app.DB.prepare(sql).bind(...args).all()).results;
  return { app, door, tool, owner, connect, send, rows, ledger, keys };
}
/** Look before applying, then apply every part, each on the ones before it. */
export async function move(at, capture, options) {
  const { bundle } = exportCapture(capture), parts = splitBundle(bundle, options), plans = [], checks = [];
  for (const [index, part] of parts.entries()) {
    const preview = await at.door.plan(Buffer.from(JSON.stringify(part)), { catchup: index > 0 || at.moved });
    await at.door.apply(preview.planId, preview.fingerprint);
    checks.push(await at.door.reconcile(preview.planId));
    plans.push(preview);
  }
  at.moved = true;
  return { bundle, parts, plans, checks };
}
