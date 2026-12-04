import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {mailProofSignature, MAIL_PROOF_PATH, MAIL_PROOF_PROTOCOL} from '@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs';
import {admissionRuntime} from './admission-runtime.mjs';
import {authBindings, testOwner, testSetupToken} from './auth.mjs';

const origin = 'https://spool.example';
const relay = 'https://relay.example.test/api/managed-mail/send';
const accountId = randomBytes(16).toString('hex');
const cloudflareEndpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`;
const ip = {'CF-Connecting-IP': '192.0.2.1'};

// Run inside the emitted Worker's D1 wrapper. The real batch commits before
// the fixture drops its reply. A later batch in the same phase keeps its reply.
function restoreAcknowledgementMeter(db, phase) {
 const metrics = {lostRestoreAcknowledgements: 0};
 const precedingPhase = phase === 'applying' ? 'staging' : 'applying';
 const currentPhase = async () => (await db.prepare(
  "SELECT phase FROM rer_portability_jobs WHERE kind='import' ORDER BY rowid DESC LIMIT 1",
 ).first())?.phase;
 const database = new Proxy(db, {get(target, key) {
  if (key !== 'batch') return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
  return async statements => {
   const before = await currentPhase();
   const result = await target.batch(statements);
   if (!metrics.lostRestoreAcknowledgements && before === precedingPhase && await currentPhase() === phase) {
    metrics.lostRestoreAcknowledgements++;
    throw new Error('Synthetic D1 restore acknowledgement lost');
   }
   return result;
  };
 }});
 return {database, metrics};
}

export async function restoreWithLostAcknowledgement(app, text) {
 const response = await fetch(app.origin + '/api/restore', {
  method: 'POST', headers: {Origin: app.origin, Cookie: app.cookie, Connection: 'close',
   'Content-Type': 'application/x-ndjson', 'X-Confirm-Restore': 'yes'}, body: text,
 });
 const body = await response.json();
 const metrics = JSON.parse(response.headers.get('X-Fixture-D1') ?? '{}');
 assert.equal(metrics.lostRestoreAcknowledgements, 1, 'the real restore batch committed and its reply was dropped');
 return {status: response.status, body};
}

export async function ownerMailInstallation(mailProvider, identityProvider, {loseAcknowledgementAt} = {}) {
 const cloudflare = mailProvider === 'cloudflare';
 const mailEndpoint = cloudflare ? cloudflareEndpoint : relay;
 const fingerprint = randomBytes(32).toString('hex');
 const versionId = randomUUID();
 const sent = [];
 // admissionRuntime writes this source into the local Worker fixture.
 const meterDatabase = loseAcknowledgementAt && {
  toString: () => `db => (${restoreAcknowledgementMeter.toString()})(db, ${JSON.stringify(loseAcknowledgementAt)})`,
 };
 const app = await admissionRuntime({
  MAIL_RECIPIENTS: 'owner', MAIL_FROM: 'noreply@relay.example.test',
  ...(cloudflare ? {MAIL_ACCOUNT_ID: accountId} : {MAIL_RELAY_URL: relay}),
  RER_DEPLOY_FINGERPRINT: fingerprint, RER_VERSION: {id: versionId, tag: '', timestamp: ''},
  ...identityProvider?.bindings,
 }, {hostedMail: true, mailProvider, meterDatabase, async networkEdge(request) {
  if (identityProvider && request.url !== mailEndpoint) return identityProvider.networkEdge(request);
  assert.equal(request.url, mailEndpoint);
  assert.equal(request.method, 'POST');
  const {to, cc = [], bcc = [], text} = await request.json();
  const recipients = cloudflare ? [...to, ...cc, ...bcc] : [to];
  assert.deepEqual(recipients, [testOwner], 'only the installation owner reaches the mail edge');
  const messageId = `<synthetic-${sent.length + 1}@relay.example.test>`;
  sent.push({recipients, text, messageId});
  if (cloudflare) return Response.json({success: true, errors: [], result: {
   message_id: messageId, queued: recipients, delivered: [], permanent_bounces: [],
  }});
  return Response.json({accepted: true, messageId}, {status: 202});
 }});

 function setCookie(response) {
  app.cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(app.cookie, 'native auth issues the owner session');
 }
 app.request = path => app.call(path, undefined, {Cookie: app.cookie});
 async function proof() {
  const before = sent.length;
  const nonce = randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + 30_000;
  const signature = await mailProofSignature(authBindings(app.origin).SESSION_SECRET, {origin, fingerprint, versionId, nonce, expiresAt});
  const response = await app.call(MAIL_PROOF_PATH, {nonce, expiresAt, signature}, {'rer-mail-proof': MAIL_PROOF_PROTOCOL});
  assert.equal(response.status, 200);
  return {result: await response.json(), deliveries: sent.slice(before)};
 }

 return {
  app,
  async bootstrap() {
   const claimed = await app.call('/auth/bootstrap', {token: testSetupToken, displayName: 'Spool owner'}, ip);
   assert.equal(claimed.status, 303);
   setCookie(claimed);
  },
  async refused(reason) {
   const {result, deliveries} = await proof();
   assert.equal(result.status, 'unverified', reason);
   assert.equal(deliveries.length, 0, reason);
  },
  async accepted(reason) {
   const {result, deliveries} = await proof();
   assert.equal(result.status, 'accepted', reason);
   assert.deepEqual(deliveries.map(message => message.recipients), [[testOwner]], reason);
   assert.equal(result.providerMessageId, deliveries[0].messageId, reason);
  },
  async confirm() {
   const before = sent.length;
   assert.equal((await app.call('/auth/magic-link', {email: testOwner}, ip)).status, 202);
   const deadline = AbortSignal.timeout(6_000);
   while (sent.length === before && !deadline.aborted) await delay(50);
   const deliveries = sent.slice(before);
   assert.deepEqual(deliveries.map(message => message.recipients), [[testOwner]], 'one sign-in link reaches the recorder');
   const token = deliveries[0].text?.match(/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/)?.[1];
   assert.ok(token, 'the recorded mail contains the native confirmation link');
   const confirmed = await app.call('/auth/confirm', {token}, ip);
   assert.equal(confirmed.status, 303);
   setCookie(confirmed);
  },
 };
}
