#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { importConnection, importDoorClient, importEndpoint, MAX_BUNDLE_BYTES } from './import-door-client.mjs';

/** The namespace the import door keeps one Sentry organization's lineage under. */
export const sentryNamespace = organization => `sentry-org:${organization}`;
function organizationOf(bytes) {
  let bundle;
  try { bundle = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { throw new Error('Export bundle is not JSON'); }
  const slug = bundle?.organization?.slug;
  if (typeof slug !== 'string' || !slug) throw new Error('Export bundle names no organization slug');
  return slug;
}

/** Spool's owner-session import client: every call goes through the import
 * door at /api/operator/import/* with the owner's cookie and exact Origin.
 * `transport(action, body, namespace)` replaces that HTTP call for a caller
 * that already holds its own authenticated request (a test runtime). */
export function sentryDoorClient({ endpoint, cookie, organization, transport, token, format='json' }) {
  const csv=format==='csv';
  if(csv&&!organization)throw new Error('The CSV requires its Sentry organization slug');
  if(token&&!transport) {
    const origin=importEndpoint(endpoint);
    transport=(action,body,namespace)=>fetch(origin+'/api/rer/import/'+action,{method:'POST',redirect:'error',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Import-Source':namespace},body:JSON.stringify(body)});
  }
  return importDoorClient({endpoint,cookie,organization,transport,namespaceOf:csv?slug=>'sentry-csv:'+slug:sentryNamespace,
    organizationOf,uploadName:csv?'sentry-errors.csv':'sentry-organization.json',maxJobRequests:200});
}

export async function sentryImportCli(args) {
  const [action, ...rest] = args, options = {};
  const verbs = ['dry-run', 'apply', 'status', 'reconcile', 'undo', 'read', 'originals', 'resume', 'approve-rules'];
  if (!verbs.includes(action)) throw new Error(`Expected ${verbs.join(', ')}`);
  const names = new Map([['--endpoint', 'endpoint'], ['--session-env', 'sessionEnv'], ['--agent-token-env', 'tokenEnv'], ['--format', 'format'], ['--file', 'file'], ['--organization', 'organization'], ['--fingerprint', 'fingerprint'], ['--plan', 'plan'], ['--job', 'job'], ['--output', 'output']]);
  for (let index = 0; index < rest.length; index++) {
    if (rest[index] === '--catchup' && !options.catchup) { options.catchup = true; continue; }
    const name = names.get(rest[index]);
    if (!name || options[name] || !rest[index + 1] || rest[index + 1].startsWith('--')) throw new Error('Invalid or duplicate option');
    options[name] = rest[++index];
  }
  if (options.sessionEnv && options.tokenEnv) throw new Error('Choose a single import identity');
  const format=options.format??(options.file?.toLowerCase().endsWith('.csv')?'csv':'json');
  if (!['csv','json'].includes(format)) throw new Error('Expected CSV or JSON');
  const nativeOnly=['read','originals','resume','approve-rules'].includes(action)||(action==='undo'&&options.job);
  let connection;
  if (options.tokenEnv) {
    if (nativeOnly) throw new Error('This action uses the native owner connection');
    if (!/^[A-Z_][A-Z0-9_]*$/i.test(options.tokenEnv) || !process.env[options.tokenEnv]) {
      throw new Error('agent-token-env must name a populated Business credential environment variable');
    }
    connection={endpoint:importEndpoint(options.endpoint),token:process.env[options.tokenEnv]};
  } else connection=importConnection(options);
  const { endpoint, cookie }=connection;
  const client=sentryDoorClient({...connection,organization:options.organization,format});
  if (action === 'dry-run') {
    if (!options.file) throw new Error('file is required');
    const bytes = await readFile(options.file); if (bytes.length > MAX_BUNDLE_BYTES) throw new Error('Export bundle exceeds 2 MiB');
    return client.plan(bytes, { catchup: options.catchup });
  }
  if (!options.organization) throw new Error('organization is required');
  if (['read', 'originals', 'resume'].includes(action) || (action === 'undo' && options.job)) return legacyJob(action, endpoint, cookie, options);
  if (!options.plan) throw new Error('plan is required');
  if (action === 'approve-rules') {
    if (!/^[a-f0-9]{64}$/.test(options.fingerprint ?? '')) throw new Error('The reviewed fingerprint is required');
    const status=await client.status(options.plan);
    if(status.job?.state!=='completed')throw new Error('Complete the reviewed import first');
    const response=await fetch(endpoint+'/api/imports/business/'+encodeURIComponent(options.plan)+'/alert-rules',{
      method:'POST',redirect:'error',headers:{Origin:endpoint,Cookie:cookie,'Content-Type':'application/json'},
      body:JSON.stringify({fingerprint:options.fingerprint})});
    if(!response.ok)throw new Error('Rule approval refused (HTTP '+response.status+')');
    return response.json();
  }
  if (action === 'apply') {
    if (!/^[a-f0-9]{64}$/.test(options.fingerprint ?? '')) throw new Error('The reviewed fingerprint is required');
    return client.apply(options.plan, options.fingerprint);
  }
  return client[action](options.plan);
}

/** Jobs the owner-session importer created before the import door: journal, private originals, resume and undo. */
async function legacyJob(action, origin, cookie, options) {
  if (!options.job) throw new Error('job is required');
  if (action === 'originals' && !options.output) throw new Error('Originals require --output FILE');
  let path = `/api/imports/sentry/${encodeURIComponent(options.organization)}/${encodeURIComponent(options.job)}`, method = 'GET';
  if (action === 'originals') path += '/originals';
  if (['resume', 'undo'].includes(action)) { path += `/${action}`; method = 'POST'; }
  let response;
  try { response = await fetch(origin + path, { method, redirect: 'error', headers: { Origin: origin, Cookie: cookie } }); } catch { throw new Error('Spool import transport failed'); }
  if (!response.ok) throw new Error(`Spool import refused (HTTP ${response.status}); inspect the authenticated workbench for the safe reason`);
  const result = await response.json();
  if (action === 'originals') { await writeFile(options.output, JSON.stringify(result), { mode: 0o600, flag: 'wx' }); return { saved: true }; }
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) sentryImportCli(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
