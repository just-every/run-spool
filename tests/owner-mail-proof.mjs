import assert from 'node:assert/strict';
import {providerClaimFixture} from './agent-door/first-project-idp.mjs';
import {testOwner} from './auth.mjs';
import {archive, restore} from './owner-erasure/helpers.mjs';
import {ownerMailInstallation, restoreWithLostAcknowledgement} from './owner-mail-runtime.mjs';

async function projects(app) {
 const response = await app.request('/api/projects');
 assert.equal(response.status, 200);
 return (await response.json()).map(project => project.id);
}

async function owner(app) {
 const response = await app.request('/auth/session');
 assert.equal(response.status, 200);
 const session = await response.json();
 assert.equal(session.kind, 'native');
 assert.equal(session.operator.email, testOwner);
 assert.equal(session.operator.role, 'owner');
 assert.equal(session.operator.status, 'active');
 return session.operator;
}

// A pending handoff is installation-local, like verified mailbox authority.
async function pendingOpen(app) {
 const id='business_open:'+crypto.randomUUID(), now=Date.now();
 await app.DB.prepare(`INSERT INTO oa_business_opens
  (id,token_hash,operator_id,operator_version,created_at,expires_at,issuer_origin,tool_origin)
  SELECT ?,?,o.id,o.version,?,?,?,? FROM oa_bootstrap b JOIN oa_operators o ON o.id=b.claim_id`)
  .bind(id,crypto.randomUUID(),now,now+60000,'https://business.example','https://spool.example').run();
 const present=async()=>Boolean(await app.DB.prepare('SELECT 1 FROM oa_business_opens WHERE id=?').bind(id).first());
 assert.ok(await present());
 return {id,present};
}

async function history(app) {
 const [bootstrap, claims, grants, identities] = await app.DB.batch([
  app.DB.prepare('SELECT * FROM oa_bootstrap ORDER BY rowid'),
  app.DB.prepare('SELECT * FROM oc_owner_claims ORDER BY rowid'),
  app.DB.prepare('SELECT * FROM oc_idp_grants ORDER BY rowid'),
  app.DB.prepare('SELECT * FROM oa_external_identities ORDER BY rowid'),
 ]);
 return {bootstrap: bootstrap.results, claims: claims.results, grants: grants.results, identities: identities.results};
}

// The source and destination acquire their own authority through the emitted Worker's native routes.
// Both configured mail transports record submissions locally without delivering anything.
const source = await ownerMailInstallation('rer');
let saved, sourceOwner;
try {
 await source.bootstrap();
 await source.confirm();
 sourceOwner = await owner(source.app);
 assert.equal((await source.app.call('/api/projects', {id: 'synthetic-restored', name: 'Synthetic restored'}, {Cookie: source.app.cookie})).status, 201);
 const pending = await pendingOpen(source.app);
 saved = (await archive(source.app)).text;
 assert.ok(!saved.includes(pending.id));
 assert.ok(await pending.present());
} finally {await source.app.close();}

for (const provider of ['rer', 'cloudflare']) {
 const losePublishAcknowledgement = provider === 'cloudflare';
 const target = await ownerMailInstallation(provider, undefined, {
  loseAcknowledgementAt: losePublishAcknowledgement ? 'complete' : undefined,
 });
 try {
  await target.bootstrap();
  const original = await owner(target.app);
  assert.notEqual(original.id, sourceOwner.id);
  const originalHistory = await history(target.app);
  assert.deepEqual(originalHistory.bootstrap.map(row => row.claim_id), [original.id]);
  await target.refused(`${provider} setup-token claim has no mailbox proof`);
  await target.confirm();
  await target.accepted(`${provider} confirmation authorizes the installation's mailbox`);
  const pending = await pendingOpen(target.app);
  const damaged = await restore(target.app, saved.replace('Synthetic restored', 'Synthetic tampered'));
  assert.ok(damaged.status >= 400, 'a damaged archive is refused');
  assert.ok(await pending.present(), 'refusal preserves the outstanding handoff');
  assert.deepEqual(await projects(target.app), [], 'a refused restore brings nothing');
  await target.accepted(`${provider} refused restore leaves delivery authorization in place`);
  const restored = await (losePublishAcknowledgement ? restoreWithLostAcknowledgement : restore)(target.app, saved);
  assert.equal(restored.status, 200, restored.body?.error);
  assert.equal(restored.body.restored, true);
  assert.ok(!await pending.present(), 'publication clears outstanding handoffs');
  assert.deepEqual(await projects(target.app), ['synthetic-restored']);
  assert.deepEqual(await owner(target.app), original, 'restore preserves the destination owner');
  assert.deepEqual(await history(target.app), originalHistory, 'restore preserves the destination claim ledger');
  await target.refused(`${provider} restored installations require fresh mailbox confirmation`);
  await target.confirm();
  assert.deepEqual(await owner(target.app), original, 'fresh confirmation signs in the same owner');
  await target.accepted(`${provider} fresh confirmation restores delivery authorization`);
  const retention = await target.app.call('/api/projects/synthetic-restored/retention',
   {cutoff: Date.now(), apply: true}, {Cookie: target.app.cookie});
  assert.equal(retention.status, 200);
  await target.accepted(`${provider} ordinary retention preserves the fresh confirmation`);
 } finally {await target.app.close();}
}

const interrupted = await ownerMailInstallation('rer', undefined, {loseAcknowledgementAt: 'applying'});
try {
 await interrupted.bootstrap();
 await interrupted.confirm();
 await interrupted.accepted('the owner confirms their mailbox before the interrupted restore');
 const restored = await restoreWithLostAcknowledgement(interrupted.app, saved);
 assert.ok(restored.status >= 400, 'the unpublished restore returns a failure');
 const job = await interrupted.app.DB.prepare("SELECT phase FROM rer_portability_jobs WHERE kind='import' ORDER BY rowid DESC LIMIT 1").first();
 assert.equal(job?.phase, 'aborted', 'the driver aborts the unpublished restore');
 assert.deepEqual(await projects(interrupted.app), [], 'the aborted restore publishes no projects');
 await interrupted.accepted('the unpublished abort preserves the verified mailbox');
} finally {await interrupted.app.close();}

const identityProvider = await providerClaimFixture();
const linked = await ownerMailInstallation('cloudflare', identityProvider);
try {
 await linked.refused('an unclaimed installation has no authorized owner mailbox');
 const claim = await identityProvider.link(linked.app);
 assert.equal(claim.status, 200, (await claim.json()).error);
 await linked.accepted('the first native provider claim carries verified owner email');
 await linked.confirm();
 const original = await owner(linked.app);
 const originalHistory = await history(linked.app);
 const {bootstrap: [bootstrap], claims: [ownerClaim], grants: [grant], identities: [identity]} = originalHistory;
 assert.equal(bootstrap.claim_id, original.id);
 assert.equal(ownerClaim.operator_id, original.id);
 assert.equal(ownerClaim.completed, 1);
 assert.equal(grant.jti, ownerClaim.jti);
 assert.equal(identity.subject, grant.subject);
 assert.equal(identity.operator_id, original.id);
 const restored = await restore(linked.app, saved);
 assert.equal(restored.status, 409, 'a linked installation is an occupied restore destination');
 assert.match(restored.body.error, /^target_not_empty(?:$|:)/);
 assert.deepEqual(await projects(linked.app), []);
 assert.deepEqual(await owner(linked.app), original);
 assert.deepEqual(await history(linked.app), originalHistory);
 await linked.accepted('the occupied-destination refusal preserves the native provider claim and mail proof');
} finally {await linked.app.close();}

console.log('Owner mail proof passed for the managed relay, Cloudflare mail, a native provider claim and both restore acknowledgement losses.');
