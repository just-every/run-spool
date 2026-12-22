#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { importConnection } from './import-door-client.mjs';
import { nativeProject, scrubbingDraft } from './sentry-privacy/convert.mjs';

/** Prepare each project's scrubbing rules from Sentry's settings (draft), or save the reviewed file (save, owner session). */
export async function sentryPrivacyCli([action, ...rest]) {
  const options = {}, names = { '--file': 'file', '--organization': 'organization', '--endpoint': 'endpoint', '--session-env': 'sessionEnv' };
  for (let index = 0; index < rest.length; index += 2) {
    const option = names[rest[index]];
    if (!option || options[option] || !rest[index + 1]) throw new Error('Invalid or duplicate option');
    options[option] = rest[index + 1];
  }
  if (!['draft', 'save'].includes(action) || !options.file) throw new Error('Expected draft or save with --file');
  const input = JSON.parse(await readFile(options.file, 'utf8'));
  if (action === 'draft') {
    if (!options.organization) throw new Error('organization is required');
    const projects = Array.isArray(input) ? input : input.projects;
    if (!Array.isArray(projects) || !projects.length) throw new Error('Expected a list of Retrieve a Project responses');
    return { organization: options.organization, projects: projects.map(project => ({ source: project.slug, project: nativeProject(options.organization, project.slug), ...scrubbingDraft(project, input.organization) })) };
  }
  const { endpoint, cookie } = importConnection(options);
  return { projects: await saveScrubbing(input, (path, method, body) => fetch(endpoint + path, { method, redirect: 'error', headers: { Origin: endpoint, Cookie: cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })) };
}
/** Preview and save each reviewed policy. A project that already has rules is left alone. */
export async function saveScrubbing({ projects }, request) {
  const saved = [];
  for (const { source, project, policy } of projects) {
    const path = `/api/projects/${encodeURIComponent(project)}/scrubbing`;
    const read = async response => { const value = await response.json().catch(() => ({})); if (!response.ok) throw new Error(`${source}: scrubbing rules refused (HTTP ${response.status}) ${value.error ?? ''}`); return value; };
    const current = await read(await request(path, 'GET'));
    if (current.revision > 0) { saved.push({ source, result: 'kept the rules already saved here' }); continue; }
    const preview = await read(await request(path + '/preview', 'POST', { policy }));
    if (!preview.token) throw new Error(`${source}: ${preview.refusal} ${JSON.stringify(preview.refusalTarget ?? {})}`);
    await read(await request(path, 'PUT', { policy, revision: preview.revision, token: preview.token }));
    saved.push({ source, result: 'saved' });
  }
  return saved;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) sentryPrivacyCli(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
