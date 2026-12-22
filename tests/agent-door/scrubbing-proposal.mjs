import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {launchBrowser} from '../browser-launch.mjs';
import {agentRuntime} from './runtime.mjs';

/** An agent finds private text in an error. The owner opens its link, previews
 * the rule and saves it. Until then nothing about capture changes. */
export async function scrubbingProposal(){
 const app=await agentRuntime();let browser;
 try{
  await app.json('/api/organization','POST',{id:'example',name:'Example Shop'});
  const project='store',root='/api/projects/'+project,person='Rowan Tester';
  const {ingestKey}=await app.json('/api/projects','POST',{id:project,name:'Store'});
  await app.json(root+'/releases','POST',{name:'1.0.0',build:'web-1'});
  const capture=async()=>{
   const event={version:1,eventId:randomUUID(),release:'1.0.0',build:'web-1',environment:'test',type:'TypeError',message:'No address for customer '+person,frames:[{file:'https://shop.example/address.js',line:4,column:1,function:'address'}]};
   return app.json('/api/ingest/'+project,'POST',event,{Authorization:'Bearer '+ingestKey,Cookie:''});
  };
  const {issue}=await capture();
  await app.adopt();
  const {key}=await app.json(root+'/keys','POST',{kind:'agent'});
  const call=(name,args)=>app.mcpWithToken(key,'tools/call',{name:'spool.'+name,arguments:{project,...args}});
  const done=answer=>{assert.equal(answer.isError,false,JSON.stringify(answer._meta?.['com.runeditrun/error']));return answer.structuredContent;};
  const messages=async()=>done(await call('packets.read',{issue})).events.map(row=>row.event.message);
  assert.match((await messages())[0],/Rowan Tester/);

  const rule={selector:'$message',pattern:'regex',regex:'customer [A-Z]',method:'mask'};
  const refused=await call('privacy.propose_rule',{...rule,regex:'(customer)+'});
  assert.equal(refused._meta['com.runeditrun/error'].code,'invalid_arguments');
  assert.match(refused._meta['com.runeditrun/error'].reason,/Repeating groups/);
  const proposed=done(await call('privacy.propose_rule',rule));
  assert.deepEqual([proposed.saved,proposed.scannedOccurrences,proposed.retainedOccurrences],[false,1,1]);
  assert.ok(proposed.matchedFields>0);
  assert.ok(proposed.url.startsWith('https://spool.example/projects/store/settings?'));
  assert.equal((await app.json(root+'/scrubbing')).revision,0,'A suggestion changes no policy');
  await capture();assert.match((await messages())[0],/Rowan Tester/);

  browser=await launchBrowser();
  const context=await browser.newContext({viewport:{width:1440,height:1000},extraHTTPHeaders:{Cookie:app.cookie}}),page=await context.newPage();
  const link=new URL(proposed.url);
  await page.goto(app.origin+link.pathname+link.search+link.hash);
  const settings=page.getByRole('region',{name:'Server scrubbing'});
  const notice=settings.getByText('This link suggests the last custom rule below, for $message.',{exact:false});await notice.waitFor();
  assert.ok((await notice.boundingBox()).y<1000,'The owner sees why the rule is there without scrolling');
  assert.equal(await settings.getByLabel('Rule selector').inputValue(),rule.selector);
  assert.equal(await settings.getByLabel('Custom regular expression',{exact:true}).inputValue(),rule.regex);
  assert.ok(!page.url().includes('scrubbing-rule'),'A reload does not add the rule again');
  const save=settings.getByRole('button',{name:'Save scrubbing rules'});
  assert.equal(await save.isDisabled(),true,'The owner previews first');
  assert.equal((await app.json(root+'/scrubbing')).revision,0,'Opening the link changes no policy');
  await mkdir('.artifacts/agent-door',{recursive:true});
  for(const [width,height] of [[390,844],[1440,1000]]){
   await page.setViewportSize({width,height});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow at '+width);
   await page.screenshot({path:`.artifacts/agent-door/scrubbing-suggestion-${width}.png`,fullPage:true});
  }
  await settings.getByRole('button',{name:'Preview scrubbing'}).click();
  await settings.getByText('Preview ready').waitFor();
  await save.click();await settings.getByText('Saved',{exact:true}).waitFor();
  assert.equal(await notice.count(),0);

  assert.equal((await app.json(root+'/scrubbing')).policy.rules[0].id,proposed.rule.id);
  assert.equal(done(await call('privacy.propose_rule',rule)).saved,true,'The agent can see that it was accepted');
  const later=await capture();
  const masked=done(await call('packets.read',{issue:later.issue})).events[0];
  assert.equal(masked.event.message,'[redacted]');
  await page.goto(app.origin+link.pathname+link.search+link.hash);
  await settings.getByText('This suggested rule is already saved.').waitFor();
  assert.equal(await settings.getByLabel('Rule selector').count(),1);
 }finally{await browser?.close();await app.stop();}
}
