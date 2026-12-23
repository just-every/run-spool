import {openAlertDetails} from './navigation.mjs';
import {mock} from 'node:test';
import {expect} from '@playwright/test';
import {baselineUI} from './alerts/baseline-ui.mjs';
import {rulesUI} from './alerts/rules-ui.mjs';
import {deliveryClock,providerSigner} from './alerts/delivery-flow.mjs';
import {queuedEntrypoint} from '@runeditrun/rer/queued-entry';
const queuedExit=await queuedEntrypoint(import.meta.url);if(queuedExit!==null)process.exit(queuedExit);
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {receiver} from './alerts/receiver.mjs';
import {alertRuntime,event,rule,setup} from './alerts/runtime.mjs';
import {launchBrowser} from './browser-launch.mjs';
import {workbenchLink} from './navigation.mjs';
const temp=await mkdtemp(resolve(tmpdir(),'spool-alert-ui-')),inbox=await receiver(resolve(temp,'receiver.sqlite'));let app,browser;
try {
 mock.timers.enable({apis:['Date'],now:deliveryClock});
 const provider=providerSigner();
 await mkdir('docs/retained-verification/alert003',{recursive:true});
 browser=await launchBrowser();const errors=[];
 for(const width of [1440,390]) {
  app=await alertRuntime(inbox,{now:deliveryClock,extraBindings:{SENDGRID_EVENT_PUBLIC_KEY:provider.key,ALERT_EVENT_PROVENANCE:'fixture'}});const auth=await setup(app);await app.json('/api/projects','POST',{id:'empty-alerts',name:'New storefront'});await app.json('/api/projects/web/alerting/rules','POST',rule('webhook'));
  const context=await browser.newContext({timezoneId:'UTC',viewport:{width,height:900}});await context.clock.setFixedTime(deliveryClock);await context.addCookies([{name:app.cookie.split('=')[0],value:app.cookie.split('=')[1],url:app.origin}]);const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.origin);await (await workbenchLink(page,'Alerts')).click();await page.getByText('This copy runs only on this computer and sends no email').waitFor();await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);
  await page.getByRole('combobox',{name:'Project',exact:true}).selectOption('empty-alerts');await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);await page.getByText('No destinations yet. Add your first email destination below.').waitFor();await page.screenshot({path:`docs/retained-verification/alert003/destinations-empty-${width}.png`,fullPage:true});await page.getByRole('button',{name:'Delivery log',exact:true}).click();await page.screenshot({path:`docs/retained-verification/alert003/deliveries-empty-${width}.png`,fullPage:true});await page.getByRole('combobox',{name:'Project',exact:true}).selectOption('web');await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);
  if(width===1440){
   const short=page.getByRole('region',{name:'Add an email alert',exact:true});
   assert.equal(await short.getByRole('button',{name:'Turn on',exact:true}).isDisabled(),true);
   await short.getByLabel('Email me at',{exact:true}).fill('synthetic-spool-short@example.test');
   const tested=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/test')&&response.request().method()==='POST');
   await short.getByRole('button',{name:'Send test email',exact:true}).click();const testResponse=await tested;assert.equal(testResponse.status(),200);assert.equal((await testResponse.json()).state,'passing');
   // The answer to "did it arrive?" often comes after the page was left.
   await page.reload();await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);
   await expect(short.getByLabel('Email me at',{exact:true})).toHaveValue('synthetic-spool-short@example.test');
   await expect(short.getByRole('button',{name:'Turn on',exact:true})).toBeEnabled();
   await short.getByRole('button',{name:'Turn on',exact:true}).click();
   await short.getByRole('status').filter({hasText:'Email alert turned on'}).waitFor();
   const shortDestination=(await app.json('/api/projects/web/alerting/destinations')).rows.find(row=>row.recipient==='synthetic-spool-short@example.test');
   const shortRule=(await app.json('/api/projects/web/alerting/rules')).find(row=>row.destination===shortDestination.id);
   assert.ok(shortRule?.enabled,'the short flow persists an enabled native email rule');
   assert.deepEqual(JSON.parse(shortRule.kinds),['new_issue','regression'],'the short flow tells of returning errors too');
   const shortDest=(await app.json('/api/projects/web/alerting/destinations')).rows.find(row=>row.id===shortRule.destination);
   assert.ok(shortDest.test.reviewed_at,'Turn on records review of the actual passing test');
   await app.db.prepare(`UPDATE alert_rules SET kinds='["new_issue"]' WHERE id=?`).bind(shortRule.id).run();
   await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();
   const offer=page.getByRole('region',{name:`Returning errors: ${shortRule.name}`,exact:true});
   await offer.getByRole('button',{name:'Add returning errors',exact:true}).click();
   await page.getByRole('status').filter({hasText:'now also tells you when a fixed error comes back'}).waitFor();await offer.waitFor({state:'detached'});
   const offered=(await app.json('/api/projects/web/alerting/rules')).find(row=>row.id===shortRule.id);
   assert.deepEqual([offered.kinds,offered.config,offered.enabled],[shortRule.kinds,shortRule.config,1],'The offer adds returns and keeps the rest of the rule');
  }
  await page.screenshot({path:`docs/retained-verification/alert003/destinations-initial-${width}.png`,fullPage:true});
  await page.getByLabel('Destination name',{exact:true}).fill(`On call ${width}`);await page.getByLabel('Destination email',{exact:true}).fill(`oncall-${width}@example.com`);await page.getByRole('button',{name:'Add destination',exact:true}).click();
  if(width===1440){
   const destination=page.locator('.alert-records > li').filter({has:page.getByRole('button',{name:`Edit destination On call ${width}`,exact:true})});
   assert.equal(await destination.locator('strong').first().innerText(),`On call ${width}`,'The destination uses the name just entered');
   assert.doesNotMatch(await destination.innerText(),/Email route \w+ [A-F0-9]{8}|Member deadline label/i,'Everyday destination details expose no generated routing alias');
  }
  await page.getByRole('button',{name:`Test On call ${width}`,exact:true}).click();await page.getByRole('status').filter({hasText:'Local development suppresses mail'}).waitFor();
  if(width===1440){
   await page.getByLabel('Rule name',{exact:true}).fill(`Browser mail ${width}`);await page.getByRole('combobox',{name:'Destination',exact:true}).selectOption({label:`On call ${width} · Email`});
   const create=page.getByRole('button',{name:'Create rule',exact:true});assert.ok(await create.isDisabled(),'A passing but unreviewed destination cannot enable a rule');
   await page.locator('button[aria-describedby]').and(create).waitFor();
   const hint=page.locator('#'+await create.getAttribute('aria-describedby'));assert.equal(await hint.count(),1);assert.match(await hint.innerText(),/review/i);
  }
  await page.getByRole('button',{name:`Review passing test for On call ${width}`,exact:true}).click();
  await page.getByRole('button',{name:`Edit destination On call ${width}`,exact:true}).click();await page.getByLabel('Destination email',{exact:true}).fill(`updated-${width}@example.com`);await page.getByRole('button',{name:'Save destination',exact:true}).click();await page.getByText(`Email · updated-${width}@example.com`,{exact:true}).waitFor();
  await page.getByRole('button',{name:`Test On call ${width}`,exact:true}).click();await page.getByRole('button',{name:`Review passing test for On call ${width}`,exact:true}).click();await page.screenshot({path:`docs/retained-verification/alert003/passing-${width}.png`,fullPage:true});
  await page.getByLabel('Rule name',{exact:true}).fill(`Browser mail ${width}`);await page.getByRole('button',{name:'Alert feed',exact:true}).click();await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);assert.equal(await page.getByLabel('Rule name',{exact:true}).inputValue(),`Browser mail ${width}`);await page.getByRole('combobox',{name:'Destination',exact:true}).selectOption({label:`On call ${width} · Email`});
  if(width===1440){
   const create=page.getByRole('button',{name:'Create rule',exact:true}),previewButton=page.getByRole('button',{name:'Preview rule',exact:true});
   assert.ok(await create.isDisabled());
   await expect(create).toHaveAttribute('aria-describedby', /\S+/);
   const hint=page.locator('#'+await create.getAttribute('aria-describedby'));
   await expect(hint,'A blocked save names the missing preview action after the reviewed destination refresh').toContainText(await previewButton.innerText());
   const nameBox=await page.getByLabel('Rule name',{exact:true}).locator('..').boundingBox(),eventsBox=await page.getByRole('group',{name:'Alert events',exact:true}).boundingBox();
   assert.ok(Math.abs(nameBox.y-eventsBox.y)<nameBox.height,'Rule fields start alongside alert events without a blank row');
  }
  await page.getByRole('button',{name:'Preview rule',exact:true}).click();await page.getByRole('region',{name:'Rule preview',exact:true}).waitFor();await page.getByRole('button',{name:'Create rule',exact:true}).click();await page.getByRole('button',{name:`Edit rule Browser mail ${width}`,exact:true}).waitFor();
  await page.reload();await (await workbenchLink(page,'Alerts')).click();await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);await page.getByRole('button',{name:`Edit rule Browser mail ${width}`,exact:true}).click();await page.getByLabel('Rule name',{exact:true}).fill(`Updated mail ${width}`);await page.getByRole('button',{name:'Preview rule',exact:true}).click();await page.getByRole('region',{name:'Rule preview',exact:true}).waitFor();await page.getByRole('button',{name:'Save rule',exact:true}).click();await page.getByRole('button',{name:`Edit rule Updated mail ${width}`,exact:true}).waitFor();
  await rulesUI(page,app,width);
  const before=(await app.json('/api/projects/web/alerting/rules')).find(r=>r.name===`Updated mail ${width}`);
  let currentLabel=`On call ${width}`;for(const nextLabel of [`Operations mailbox ${width}`,`On call ${width}`]){await page.getByRole('button',{name:`Edit destination ${currentLabel}`,exact:true}).click();await page.getByLabel('Destination name',{exact:true}).fill(nextLabel);await page.getByRole('button',{name:'Save destination',exact:true}).click();await page.getByRole('status').filter({hasText:'Existing rules and queued work continue.'}).waitFor();const kept=(await app.json('/api/projects/web/alerting/rules')).find(r=>r.id===before.id);assert.deepEqual([kept.destination,kept.revision,kept.enabled],[before.destination,before.revision,1]);currentLabel=nextLabel;}
  await page.getByRole('button',{name:`Edit destination On call ${width}`,exact:true}).click();await page.getByLabel('Destination email',{exact:true}).fill(`rotated-${width}@example.com`);await page.getByRole('button',{name:'Save destination',exact:true}).click();await page.getByText(`Email · rotated-${width}@example.com`,{exact:true}).waitFor();
  const after=(await app.json('/api/projects/web/alerting/rules')).find(r=>r.id===before.id);assert.equal(after.revision,before.revision+1);assert.notEqual(after.destination,before.destination);assert.equal(after.enabled,0);
  await page.getByText('This destination needs a passing test and your review before this rule can be enabled.',{exact:true}).waitFor();await page.screenshot({path:`docs/retained-verification/alert003/disabled-review-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:`Test On call ${width}`,exact:true}).click();await page.getByRole('button',{name:`Review passing test for On call ${width}`,exact:true}).click();await page.getByRole('button',{name:`Edit rule Updated mail ${width}`,exact:true}).click();await page.getByLabel('Enabled',{exact:true}).check();await page.getByRole('button',{name:'Preview rule',exact:true}).click();await page.getByRole('region',{name:'Rule preview',exact:true}).waitFor();await page.getByRole('button',{name:'Save rule',exact:true}).click();
  const archive=await (await app.request('/api/archive')).text();assert.ok(!archive.includes(`rotated-${width}@example.com`));
  await app.json('/api/ingest/web','POST',event(`browser-${width}`,{message:'Payment confirmation callback failed',frames:[{file:`https://app.example.com/ui-${width}.js`,line:1,column:0,function:'browser'}]}),auth);await app.schedule(Date.now());
  await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByRole('button',{name:'Delivery log',exact:true}).click();await page.getByText('suppressed locally',{exact:true}).first().waitFor();// Keep the exact opener: a pending alerts refresh can prepend newer deliveries.
  if(width===1440){
   const localDelivery=page.locator('.alert-records > li').filter({has:page.getByText('suppressed locally',{exact:true})}).first();
   const stray=await localDelivery.locator(':scope > div').evaluate(div=>Array.from(div.childNodes).filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent.trim()).filter(Boolean));
   assert.deepEqual(stray,[],'A suppressed mail row has no unlabelled numeric text');
   assert.doesNotMatch(await localDelivery.locator('strong').innerText(),/accepted|delivered/i);
  }
  const deliveryDetails=await page.getByRole('button',{name:/Details: Delivery/}).first().elementHandle();assert.ok(deliveryDetails);await deliveryDetails.click();await page.getByRole('dialog').getByRole('heading',{name:'Saved delivery facts'}).waitFor();await page.waitForFunction(()=>document.querySelector('[role=dialog]')?.contains(document.activeElement),null,{timeout:5000}).catch(()=>{});assert.ok(await page.getByRole('dialog').evaluate(dialog=>dialog.contains(document.activeElement)));// close() queues the native close event; wait for that event and React's onClose handler.
  const dismissal=await page.getByRole('dialog').evaluateHandle(dialog=>{const state={closed:false};dialog.addEventListener('close',()=>{state.closed=true;},{once:true});return state;});
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});await page.waitForFunction(({closed})=>closed,dismissal,{timeout:5000});await dismissal.dispose();
  assert.ok(await deliveryDetails.evaluate(button=>document.activeElement===button));await deliveryDetails.dispose();
  await page.locator('.alert-records a').first().click();await page.getByRole('heading',{name:'Reproduce and fix',exact:true}).waitFor();await (await workbenchLink(page,'Alerts')).click();await page.getByRole('button',{name:'Delivery log',exact:true}).click();
  inbox.statuses.push(429);await app.json('/api/ingest/web','POST',event(`retry-${width}`,{message:'Checkout confirmation timed out',frames:[{file:`https://app.example.com/retry-${width}.js`,line:1,column:0,function:'retry'}]}),auth);await app.schedule(Date.now());await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByText('retrying',{exact:true}).first().waitFor();
  inbox.statuses.push(503);await app.json('/api/ingest/web','POST',event(`uncertain-${width}`,{message:'Invoice receipt could not be queued',frames:[{file:`https://app.example.com/uncertain-${width}.js`,line:1,column:0,function:'uncertain'}]}),auth);await app.schedule(Date.now()+2000);await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByText('uncertain',{exact:true}).first().waitFor();
  await app.json('/api/ingest/web','POST',event(`blocked-${width}`,{message:'Inventory reservation failed',frames:[{file:`https://app.example.com/blocked-${width}.js`,line:1,column:0,function:'blocked'}]}),{...auth,'x-fixture-unconfigured':'egress'});await app.json('/__fixture/schedule','POST',{time:Date.now(),disableEgress:true});await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByText('blocked',{exact:true}).first().waitFor();
  const email=(await app.json('/api/projects/web/alerting/deliveries')).find(d=>d.channel==='mail'&&d.state==='accepted');
  const emailRecipient=JSON.parse((await app.db.prepare('SELECT message FROM alert_mail_jobs WHERE id=?').bind(email.id).first()).message).to[0];
  for(const [kind,label] of [['delivered','delivered'],['bounce','bounced'],['spamreport','complained']]){
   const signed=provider.sign([{sg_event_id:crypto.randomUUID(),sg_message_id:'ui-fixture',email:emailRecipient,event:kind,timestamp:Math.floor(Date.now()/1000),rer_delivery_id:email.id}]);
   assert.equal((await app.request('/api/alert-events/sendgrid/web','POST',signed.body,signed.headers)).status,200);
   await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByText(new RegExp('Recipient: '+label)).first().waitFor();await page.screenshot({path:`docs/retained-verification/alert003/${label}-${width}.png`,fullPage:true});
  }
  await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);
  await app.db.prepare("UPDATE alert_destination_tests SET tested_at=? WHERE destination='webhook-v1'").bind(Date.now()-61000).run();
  await page.route('**/destinations/webhook-v1/test',route=>route.continue({headers:{...route.request().headers(),'x-fixture-unconfigured':'egress'}}));
  await page.getByRole('button',{name:'Test Verified receiver',exact:true}).click();await page.getByText(/failing test/).first().waitFor();await page.unroute('**/destinations/webhook-v1/test');await page.screenshot({path:`docs/retained-verification/alert003/failing-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Digests and snoozes',exact:true}).click();await page.getByRole('heading',{name:'Timezone digests'}).waitFor();await page.screenshot({path:`docs/retained-verification/alert003/controls-empty-${width}.png`,fullPage:true});
  await page.getByLabel('Project timezone (IANA)').fill('America/New_York');await page.getByLabel('Project digest destination',{exact:true}).selectOption({label:`On call ${width}`});await page.getByLabel('daily',{exact:true}).check();await page.getByLabel('weekly',{exact:true}).check();await page.getByRole('button',{name:'Save digest settings',exact:true}).click();await page.getByRole('status').filter({hasText:'Saved.'}).waitFor();
  await page.getByLabel('Snooze scope',{exact:true}).selectOption('rule');await page.getByLabel('Snooze target',{exact:true}).selectOption({label:`Updated mail ${width}`});
  const expiry=Date.now()+120000,local=new Date(expiry).toISOString().slice(0,16);await page.getByLabel('Snooze expiry (your local time)').fill(local);await page.getByRole('button',{name:'Snooze until expiry',exact:true}).click();await page.getByText('snoozed',{exact:false}).first().waitFor();
  const heldEvent={message:'Order confirmation failed during maintenance',frames:[{file:`https://app.example.com/held-${width}.js`,line:1,column:0,function:'held'}]};
  const heldCapture=await app.json('/api/ingest/web','POST',event(`held-ui-${width}`,heldEvent),auth),heldIssue=(await app.json('/api/projects/web/issues')).find(issue=>issue.id===heldCapture.issue);
  await app.json('/api/projects/web/issues/'+heldIssue.id,'PATCH',{state:'resolved',resolution:'plain',revision:heldIssue.revision});await app.json('/api/ingest/web','POST',event(`held-regression-${width}`,heldEvent),auth);
  if(width===1440)assert.ok((await app.json('/api/projects/web/alerts')).some(alert=>alert.issue===heldIssue.id&&alert.kind==='regression'),'A regression is held alongside the first capture');
  await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByRole('button',{name:'Delivery log',exact:true}).click();await page.getByText('snoozed',{exact:true}).first().waitFor();await page.screenshot({path:`docs/retained-verification/alert003/snoozed-delivery-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Digests and snoozes',exact:true}).click();await page.getByRole('heading',{name:/Held alerts \([1-9]/}).waitFor();const heldRows=page.getByRole('heading',{name:/Held alerts/}).locator('..').locator('ul').last();
  async function readableHeld(){if(width!==1440)return;const controls=await app.json('/api/projects/web/alerting/controls');assert.ok(controls.held.length);const text=await heldRows.innerText();for(const row of controls.held){const issue=(await app.json('/api/projects/web/issues')).find(issue=>issue.id===row.issue),rule=(await app.json('/api/projects/web/alerting/rules')).find(rule=>rule.id===row.rule_id);assert.ok(issue&&rule);assert.ok(text.includes(issue.short_id)||text.includes(issue.title),'Held history names its issue');assert.ok(text.includes(rule.name),'Held history names its rule');assert.ok(!text.includes(row.issue)&&!text.includes(row.rule_id),'Held history hides stored identities');}assert.doesNotMatch(text,/\b[0-9a-f]{64}\b|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i);}
  await readableHeld();await page.screenshot({path:`docs/retained-verification/alert003/snoozed-${width}.png`,fullPage:true});
  await app.schedule(expiry+1000);await app.schedule(expiry+2000);await page.getByRole('button',{name:'Delivery log',exact:true}).click();await page.getByRole('button',{name:'Digests and snoozes',exact:true}).click();await page.getByText(/expired · resumption recorded/).first().waitFor();if(width===1440){const controls=await app.json('/api/projects/web/alerting/controls'),notice=controls.digests.find(row=>row.kind==='resumption'),snooze=controls.snoozes.find(row=>row.id===notice.period);const history=page.locator('.alert-records li').filter({hasText:/^resumption/}).first();assert.doesNotMatch(await history.innerText(),/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\{\s*"/i);assert.ok((await history.innerText()).includes(`Updated mail ${width}`),'Resumption names the exact snoozed rule');assert.ok((await history.innerText()).includes(new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:controls.settings.timezone}).format(snooze.until)),'Resumption includes its actual expiry period');await history.locator('summary').click();assert.doesNotMatch(await history.innerText(),/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i);}const resumption=page.locator('.alert-records > li').filter({has:page.locator('strong').filter({hasText:/resumption · personal/})}).first();await resumption.getByText(/suppressed locally/).waitFor();if(width===1440){assert.doesNotMatch(await resumption.locator('strong').innerText(),/accepted|delivered/i);assert.match(await resumption.innerText(),/no email sent/i);}await page.screenshot({path:`docs/retained-verification/alert003/expired-${width}.png`,fullPage:true});
  await readableHeld();await page.getByRole('button',{name:'Release expired held alerts',exact:true}).click();await heldRows.getByText(/released/).first().waitFor();await readableHeld();await page.screenshot({path:`.artifacts/held-released-${width}.png`,fullPage:true});
  /* A run that is full leaves the digest to the next minute. */for(const minute of [0,1])await app.schedule(Date.parse('2026-11-02T14:00:00Z')+minute*60000);await page.getByRole('button',{name:'Delivery log',exact:true}).click();await page.getByRole('button',{name:'Digests and snoozes',exact:true}).click();const digest=page.locator('.alert-records > li').filter({has:page.locator('strong').filter({hasText:/daily · project/})}).first();await digest.getByText(/suppressed locally/).waitFor();if(width===1440){assert.doesNotMatch(await digest.locator('strong').innerText(),/accepted|delivered/i);assert.match(await digest.innerText(),/no email sent/i);}await page.screenshot({path:`docs/retained-verification/alert003/digest-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Needs attention',exact:true}).click();await page.getByText(/held alert backlog/).first().waitFor();await page.screenshot({path:`docs/retained-verification/alert003/attention-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Alert feed',exact:true}).click();await page.getByRole('button',{name:'Open issue',exact:true}).first().waitFor();
  await page.getByRole('combobox',{name:'Project',exact:true}).selectOption('other');await page.getByRole('button',{name:'Delivery log',exact:true}).click();assert.equal(await page.getByRole('button',{name:/Details: Delivery/}).count(),0);await page.getByRole('combobox',{name:'Project',exact:true}).selectOption('web');
  await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);await page.getByRole('button',{name:`Edit rule Updated mail ${width}`,exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.getByRole('button',{name:'Alert feed',exact:true}).focus();await page.keyboard.press('Enter');await page.getByRole('button',{name:'Open issue',exact:true}).first().waitFor();
  const html=await page.content();assert.ok(!html.includes('alert-owner@example.com'));assert.ok(!html.includes(app.bindings.ALERT_DESTINATION_HASH_KEY));
  await mkdir('.artifacts/alerts',{recursive:true});await page.screenshot({path:`.artifacts/alerts/journey-${width}.png`,fullPage:true});await context.close();await app.close();app=null;
 }
 mock.timers.reset();
 await baselineUI(browser);
 await (await import('./slack-ui.mjs')).slackUI(browser,inbox);
 await (await import('./oncall-ui.mjs')).oncallUI(browser,inbox);
 assert.deepEqual(errors,[]);console.log('ALERT-003 destination tests, delivery states, timezone digests and snoozing never hide loss. Alert browser journeys passed at 1440 and 390: persisted rule create/edit/reload, real feed/delivery/webhook state, project isolation and keyboard navigation.');
}finally{mock.timers.reset();await browser?.close();await app?.close();await inbox.close();await rm(temp,{recursive:true,force:true});}
