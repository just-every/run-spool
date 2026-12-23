import { createHash } from 'node:crypto';

const CHUNK = 65_536;
export const MAX_BUNDLE_BYTES = 2 * 1024 * 1024;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** What to do about a refusal that waits for another import or for a person. */
const nextSteps = {
  namespace_has_pending_import: 'an earlier preview of this source is not applied yet; apply it, or cancel it with undo --plan and that preview\'s planId, then preview again',
  approval_required: 'your Business policy asks for a person here, and this step has no request of its own: the owner can allow it for you in Business ("Everyday work" to preview, "Sensitive information" to apply, "Deleting information" to undo an applied import), or run this step from their own session with --session-env',
  approval_rejected: 'the owner declined this import; give the preview up with undo --plan and its planId',
  native_edit_conflict: 'errors have arrived or people have changed something in the imported projects since; an undo would lose that, so it does not run',
  import_superseded: 'a later import of this source holds these records; use its planId, and undo newest first',
};
// A remote body is not a safe diagnostic: expose only bounded error codes.
export const refusalCode = body => typeof body?.error === 'string' && /^[a-z0-9_]{1,80}$/i.test(body.error) ? body.error : undefined;
/** What the owner's Business needs to show the request: ids and digests, and no words of the import. */
function businessRequest(value, request) {
  const text = JSON.stringify(value?.arguments ?? null);
  return value?.tool === 'native_approval.reference' && value.arguments?.id === request && text.length <= 8000 && /^[\x20-\x7e]*$/.test(text) ? { tool: value.tool, arguments: value.arguments } : undefined;
}
/** A held apply names its request. Only the request's ID is taken from the answer; the address is this Spool's own. */
export function importRefusal(status, result, origin) {
  const code = refusalCode(result), request = result?.details?.approval?.id;
  const approval = code === 'approval_required' && origin && /^[0-9a-f-]{36}$/.test(request) ? `${origin}/agents/approvals/${request}` : undefined;
  const today = approval && businessRequest(result.details.business_request, request);
  const next = approval ? `the owner decides on this one import at ${approval}; after the yes, repeat the same command. A changed file is asked again${today ? `. To put it on the owner's Today, call ${today.tool} at your Business with these arguments, unchanged: ${JSON.stringify(today.arguments)}` : ''}` : nextSteps[code];
  return Object.assign(new Error(`Spool import refused (HTTP ${status}${code ? `: ${code}` : ''})${next ? `: ${next}` : ''}`), { status, code, ...approval ? { approval } : {}, ...today ? { business_request: today } : {} });
}
/** An agent's preview that never ran holds no Spool data: giving it up deletes nothing. Null when there is something to undo. */
export async function cancelUnused(call, planId) {
  if ((await call('status', { planId })).job) return null;
  try { return await call('cancel', { planId }); } catch (error) { if (error.code !== 'plan_cancel_refused') throw error; return null; }
}
/** Keep import credentials at the exact app origin. */
export function importEndpoint(value) {
  let endpoint;
  try { endpoint = new URL(value); } catch { throw new Error('Endpoint must be an HTTP(S) origin without credentials'); }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/' || !['http:', 'https:'].includes(endpoint.protocol)) throw new Error('Endpoint must be an HTTP(S) origin without credentials');
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)) throw new Error('Spool import credentials require HTTPS outside loopback');
  return endpoint.origin;
}

export function importConnection(options) {
  const endpoint=importEndpoint(options.endpoint);
  if (!/^[A-Z_][A-Z0-9_]*$/i.test(options.sessionEnv ?? '') || !process.env[options.sessionEnv]) throw new Error('session-env must name a populated owner session environment variable');
  return { endpoint, cookie: process.env[options.sessionEnv] };
}

/** The approved agent's transport: its Business token in place of the owner's session. */
export const agentTransport = (origin, token) => (action, body, namespace, headers) => fetch(origin + '/api/rer/import/' + action, { method: 'POST', redirect: 'error',
  headers: { ...headers, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Import-Source': namespace }, body: JSON.stringify(body) });
export function agentConnection(options) {
  if (options.sessionEnv) throw new Error('Choose a single import identity');
  if (!/^[A-Z_][A-Z0-9_]*$/i.test(options.tokenEnv) || !process.env[options.tokenEnv]) throw new Error('agent-token-env must name a populated Business credential environment variable');
  return { endpoint: importEndpoint(options.endpoint), token: process.env[options.tokenEnv] };
}

/** Shared owner-session transport. Vendor adapters supply identity extraction;
 * uploaded bytes are never translated into another vendor's export format. */
export function importDoorClient({ endpoint, cookie, organization, transport, namespaceOf, organizationOf, uploadName, agent }) {
  transport ??= (action, body, namespace, headers) => {
    const url = new URL(endpoint), origin = url.origin;
    // Local Workers can retire an idle socket during a bounded apply. Use a
    // fresh connection across local requests, without replaying a write.
    const connection = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? {Connection:'close'} : {};
    return fetch(`${origin}/api/operator/import/${action}`, { method: 'POST', redirect: 'error',
      headers: { ...connection, ...headers, Origin: origin, Cookie: cookie, 'Content-Type': 'application/json', 'X-Import-Source': namespace }, body: JSON.stringify(body) });
  };
  async function call(action, body, namespace = namespaceOf(organization)) {
    let remaining=Infinity;
    for (;;) {
      let response;
      try { response = await transport(action, body, namespace, { 'X-Import-Report-Pages': '1' }); } catch { throw new Error('Spool import transport failed'); }
      const result = await response.json().catch(() => ({}));
      const code = refusalCode(result);
      if(response.status===409 && code==='import_lineage_verification_pending' && Number.isSafeInteger(result.details?.remaining)
        && result.details.remaining>0 && result.details.remaining<remaining) {remaining=result.details.remaining;continue;}
      if (!response.ok) throw importRefusal(response.status, result, endpoint && new URL(endpoint).origin);
      return result;
    }
  }
  async function until(action, body, state) {
    let previous;
    for (;;) {
      const result = await call(action, body);
      const job=result.job;
      if (job?.state === state || action==='undo' && (job?.state==='rolled_back' || result.state==='cancelled')) return result;
      const pending = action==='undo' ? ['undoing','rolling_back'] : ['queued','applying'];
      if (!pending.includes(job?.state)) throw new Error(`Import ${action} stopped before completion; inspect authenticated status`);
      if (!Number.isSafeInteger(job.fence) || previous && (previous.id!==job.id || job.fence<=previous.fence)) {
        throw new Error(`Import ${action} made no progress; inspect authenticated status`);
      }
      previous=job;
    }
  }
  async function reconcile(planId) {
    const result = await call('reconcile', { planId });
    let {cursor,recordTotal} = result;
    delete result.cursor;
    delete result.recordTotal;
    const projects = result.projectIds && new Set(result.projectIds);
    const seen = new Set();
    while (cursor) {
      if (seen.has(cursor)) throw new Error('Import reconcile repeated a record page');
      seen.add(cursor);
      const page = await call('reconcile', { planId, cursor });
      if (page.planId !== planId || page.fingerprint !== result.fingerprint) throw new Error('Import reconcile changed plans while paging');
      result.ok &&= page.ok;
      result.sourceIds.push(...page.sourceIds);
      for (const field of ['sourceRecords','present','explained','kept','nativeTargets']) result.counts[field] = (result.counts[field] ?? 0) + (page.counts[field] ?? 0);
      for (const [kind,count] of Object.entries(page.counts.byKind)) result.counts.byKind[kind] = (result.counts.byKind[kind] ?? 0) + count;
      for (const id of page.projectIds ?? []) projects?.add(id);
      if (result.sentry) result.sentry.nativeBytes += page.nativeBytes ?? 0;
      cursor = page.cursor;
    }
    if (recordTotal!==undefined && result.counts.sourceRecords!==recordTotal) throw new Error('Import reconcile has incomplete records');
    if (projects) result.projectIds = [...projects].sort();
    return result;
  }
  return {
    call,
    async upload(bytes, name = uploadName) {
      if (!bytes.length) throw new Error('Export bundle is empty');
      if (bytes.length > MAX_BUNDLE_BYTES) throw new Error('Export bundle exceeds 2 MiB');
      organization ??= organizationOf(bytes);
      const bundleSha256 = sha256(bytes), totalChunks = Math.ceil(bytes.length / CHUNK);
      let uploadId;
      for (let index = 0; index < totalChunks; index++) {
        const chunk = bytes.subarray(index * CHUNK, (index + 1) * CHUNK);
        uploadId = (await call('uploads', { ...uploadId ? { uploadId } : {}, name, bundleSha256, totalBytes: bytes.length, totalChunks, index,
          chunkSha256: sha256(chunk), base64: Buffer.from(chunk).toString('base64') })).uploadId;
      }
      const inventory = await call('uploads', { uploadId });
      if (!inventory.complete || inventory.bundleSha256 !== bundleSha256) throw new Error('Upload incomplete');
      return inventory;
    },
    async plan(bytes, { catchup } = {}) {
      const { uploadId } = await this.upload(bytes);
      const result = await call('plan', { uploadId, ...catchup ? { catchup: true } : {} });
      let {goneCursor} = result;
      delete result.goneCursor;
      const seen = new Set();
      while (goneCursor) {
        if (seen.has(goneCursor)) throw new Error('Import plan repeated a record page');
        seen.add(goneCursor);
        const page = await call('plan', { planId:result.planId, goneCursor });
        if (page.planId !== result.planId) throw new Error('Import preview changed plans while paging');
        result.differences.gone.push(...page.gone);
        goneCursor = page.goneCursor;
      }
      if (result.summary.gone !== result.differences.gone.length) throw new Error('Import preview has incomplete prior records');
      return { organization, namespace:namespaceOf(organization),uploadId,...result };
    },
    apply: (planId, reviewedFingerprint) => until('apply', { planId, reviewedFingerprint }, 'completed'),
    status: planId => call('status', { planId }),
    reconcile,
    undo: async planId => agent && await cancelUnused(call, planId) || until('undo', { planId }, 'undone'),
    get organization() { return organization; },
  };
}
