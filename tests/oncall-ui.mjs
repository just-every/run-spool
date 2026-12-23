// [ALERT-002] Reuses the alert journey's browser; real UI, recorded Oncall edge.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import {sentry} from './alerts-metric.mjs';
import {alertRuntime} from './alerts/runtime.mjs';
import {openAlertDetails,workbenchLink} from './navigation.mjs';
import {oncallReceiver} from './oncall-flow.mjs';
export async function oncallUI(browser,inbox){
 await mkdir('.artifacts/oncall',{recursive:true});
 for(const width of [1440,390]){
  const edge=await oncallReceiver(),app=await alertRuntime(inbox,{configure:false,oncall:edge.url}),context=await browser.newContext({viewport:{width,height:1000}});
  try{
   const project=await app.json('/api/projects','POST',{id:'web',name:'Harbor checkout'});await app.json('/api/projects/web/releases','POST',{name:'r1',build:'b1'});
   const hit=async(error,person)=>{const r=await sentry(app,project,[['event',{event_id:crypto.randomUUID().replaceAll('-',''),timestamp:Date.now()/1000,platform:'javascript',environment:'production',release:'r1',dist:'b1',user:{id:person},exception:{values:[{type:'Error',value:error,stacktrace:{frames:[{filename:`https://shop.example.com/${error.length}.js`,function:'pay',lineno:9,colno:4,in_app:true}]}}]}}]]);assert.ok(r.ok,await r.text());};
   await hit('Old banner missing','person-1');
   await context.addCookies([{name:app.cookie.split('=')[0],value:app.cookie.split('=')[1],url:app.origin}]);const page=await context.newPage();await page.goto(app.origin);
   await (await workbenchLink(page,'Alerts')).click();await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);
   const key=createHash('sha256').update('synthetic key '+width).digest('hex'),section=page.getByRole('region',{name:'Oncall destinations',exact:true});edge.register(createHash('sha256').update(key).digest('hex'));
   const inspect=async name=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual((await new AxeBuilder({page}).analyze()).violations.filter(v=>['serious','critical'].includes(v.impact)),[]);await page.screenshot({path:`.artifacts/oncall/${name}-${width}.png`,fullPage:true});};
   await section.getByLabel('Oncall event address',{exact:true}).fill('https://oncall.example.com/api/ingress/spool-web');
   await section.getByLabel('Oncall service ID',{exact:true}).fill('shop');await section.getByLabel('Oncall private key',{exact:true}).fill(key);
   await section.getByRole('button',{name:'Connect Oncall',exact:true}).click();await section.getByRole('button',{name:'Test On call',exact:true}).click();
   await section.getByRole('button',{name:'Review passing test for On call',exact:true}).click();await section.getByText('Passing result reviewed',{exact:true}).waitFor();
   assert.equal(await section.getByLabel('Oncall private key',{exact:true}).inputValue(),'');assert.ok(!(await page.content()).includes(key),'the key is not shown again');assert.equal(edge.pages().length,0);
   // Choosing Oncall proposes the first rule: errors that hit several people.
   await page.getByRole('combobox',{name:'Destination',exact:true}).selectOption({label:'On call · Oncall'});
   assert.equal(await page.getByLabel('People hit before alerting',{exact:true}).inputValue(),'3');assert.equal(await page.getByLabel('Reactivation',{exact:true}).isChecked(),true);
   await page.getByRole('button',{name:'Preview rule',exact:true}).click();await page.getByRole('region',{name:'Rule preview',exact:true}).waitFor();await page.getByRole('button',{name:'Create rule',exact:true}).click();
   await page.getByText(/Once 3 people are hit/).first().waitFor();await inspect('rules');
   for(const person of ['person-1','person-2','person-3'])await hit('Payment failed',person);
   await app.schedule(Date.now());assert.equal(edge.pages().length,1);
   await page.getByRole('button',{name:'Refresh alerts',exact:true}).click();await page.getByRole('button',{name:'Delivery log',exact:true}).click();await page.getByText(/^Oncall · 1 attempt$/).waitFor();await inspect('deliveries');
   // Editing a rule keeps its number of people.
   await page.getByRole('button',{name:'Rules',exact:true}).click();await openAlertDetails(page);await page.getByRole('button',{name:'Edit rule Errors that hit several people',exact:true}).click();
   assert.equal(await page.getByLabel('People hit before alerting',{exact:true}).inputValue(),'3');
   page.once('dialog',dialog=>dialog.accept());await section.getByRole('button',{name:'Remove On call',exact:true}).click();await section.getByRole('status').filter({hasText:'Oncall destination removed.'}).waitFor();
   assert.equal((await app.json('/api/projects/web/alerting/rules'))[0].enabled,0);
  }finally{await context.close();await app.close();await edge.close()}
 }
 console.log('[ALERT-002] Oncall connect/test/review/remove, proposed rule and delivery log at 1440/390: no overflow, serious Axe finding or shown key');
}
