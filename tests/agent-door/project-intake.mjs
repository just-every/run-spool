import assert from 'node:assert/strict';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {agentRuntime} from './runtime.mjs';
import {csvHistory, pairedDoor} from '../sentry-import/policy-effects-fixture.mjs';

export async function projectIntake() {
 const app = await agentRuntime({}, undefined, {mailProvider:'none'});
 try {
  await app.adopt();
  const project = 'harbor', website = 'https://harbor.example', release = '1.0.0', build = 'web-1';
  const key = randomBytes(32).toString('hex'), ingestKeySha256 = createHash('sha256').update(key).digest('hex');
  const connected = await app.call('spool.projects.connect', {workspace:'Harbor Shop', name:'Harbor', projectId:project,
   website, release, build, ingestKeySha256, idempotency_key:randomUUID()});
  assert.equal(connected.isError, false);
  const privateValues = [key, ingestKeySha256, website, 'private-canary'];
  const list = async () => {
   const answer = await app.call('spool.projects.list', {}, {scope:'spool:evidence'});
   assert.equal(answer.isError, false);
   const text = JSON.stringify(answer);
   for (const secret of privateValues) assert.ok(!text.includes(secret));
   assert.deepEqual(JSON.parse(answer.content[0].text), answer.structuredContent);
   return Object.fromEntries(answer.structuredContent.items.map(row => [row.id, row]));
  };
  const first = (await list())[project];
  assert.ok(new URL(first.sentry_dsn).username === 'INGEST_KEY');
  assert.equal(first.intake?.status, 'no_intake');
  assert.match(first.intake.why, /no error events/i);
  assert.match(first.intake.next, /website.*error relay/i);
  assert.match(first.intake.next, /private/i);
  assert.match(first.intake.next, /no test event/i);
  const verified = await app.call('spool.projects.verify_intake', {project, release, build, ingestKeySha256, idempotency_key:randomUUID()});
  assert.equal(verified.structuredContent.outcome, 'verified');
  assert.equal((await list())[project].intake.status, 'no_intake', 'Quiet verification is not a receipt');
  for (const table of ['events','outcomes','issues','alerts','alert_intents','alert_mail_jobs'])
   assert.equal(await app.DB.prepare('SELECT COUNT(*) FROM '+table).first('COUNT(*)'), 0, table);

  // Only the control project receives fictional requests. No issue or time filter applies to the list.
  const control = await app.json('/api/projects','POST',{id:'pier',name:'Pier'});
  privateValues.push(control.ingestKey);
  const root = '/api/projects/pier';
  await app.json(root+'/releases','POST',{name:release,build});
  const send = headers => app.request('/api/ingest/pier','POST',{version:1,eventId:randomUUID(),release,build,
   environment:'test',type:'HarborError',message:'private-canary',frames:[{file:'https://pier.example/app.js',line:1,column:0,function:'pay'}]},
   {Cookie:'',Authorization:'Bearer '+control.ingestKey,...headers});
  const invalid = await app.request('/api/ingest/pier','POST',{version:1},{Cookie:'',Authorization:'Bearer '+control.ingestKey});
  assert.equal(invalid.status, 400);
  await invalid.body.cancel();
  assert.equal((await list()).pier.intake.status, 'other_receipts');
  const filtered = await send({Origin:website});
  assert.equal((await filtered.json()).outcome, 'filtered');
  assert.equal((await list()).pier.intake.status, 'filtered');
  const accepted = await send({});
  assert.equal(accepted.status, 201);
  const {issue} = await accepted.json();
  const [row] = await app.json(root+'/issues');
  await app.json(root+'/issues/'+issue,'PATCH',{state:'resolved',resolution:'plain',revision:row.revision});
  assert.deepEqual((await app.call('spool.issues.list',{project:'pier',state:'open'})).structuredContent.items, []);
  const live = await list();
  assert.equal(live.pier.intake.status, 'received');
  assert.equal(live[project].intake.status, 'no_intake');

  const earlier = Date.now()-100*86400000;
  await app.DB.batch([
   app.DB.prepare('UPDATE projects SET created=?').bind(earlier-1000),
   app.DB.prepare('UPDATE events SET received=?').bind(earlier),
   app.DB.prepare('UPDATE outcomes SET window=?').bind(Math.floor(earlier/60000)*60000),
   app.DB.prepare('UPDATE capture_sources SET window=?').bind(Math.floor(earlier/60000)*60000),
  ]);
  const aged = await list();
  assert.equal(aged[project].intake.status, 'unknown');
  assert.match(aged[project].intake.why, /earlier/i);
  assert.equal(aged.pier.intake.status, 'quiet');
  assert.equal(aged.pier.intake.last_received_iso, new Date(earlier).toISOString());
  assert.equal((await app.json(root+'/retention','POST',{cutoff:Date.now(),apply:true})).events, 1);
  assert.equal((await list()).pier.intake.status, 'not_retained');

  // A historical event alone says nothing about the current website connection.
  const door = pairedDoor(app, 'harbor-history', 'csv');
  const plan = await door.plan(csvHistory());
  await door.apply(plan.planId, plan.fingerprint);
  const imported = Object.values(await list()).find(row => ![project, 'pier'].includes(row.id));
  assert.equal(imported.intake.status, 'history_only');

  // Make the evidence read genuinely unavailable in this disposable D1.
  await app.DB.prepare('ALTER TABLE outcomes RENAME TO unavailable_outcomes').run();
  try {
   const failed = await list();
   assert.equal(failed[project].intake.status, 'unavailable');
   assert.equal(failed.pier.intake.status, 'unavailable');
  } finally { await app.DB.prepare('ALTER TABLE unavailable_outcomes RENAME TO outcomes').run(); }
  assert.equal((await list()).pier.intake.status, 'not_retained');
 } finally { await app.stop(); }
}

if (import.meta.main) await projectIntake();
