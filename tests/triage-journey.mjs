import {registerReleaseAndReturn} from './release-registration.mjs';
import {chooseLocalAgentPolicy} from './agent-door/local-policy.mjs';
import { operatorUi } from './operator-ui.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {damagedRestoreUI,erasedRestoreUI} from './restore-refusal-ui.mjs';
import {archiveProjection} from './archive.mjs';
import {downloadBrowserArchive} from './archive-download-ui.mjs';
import {expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import {startTestWorker} from './worker.mjs';
import {assertSignInForm,signIn,testOwner,openGate} from './auth.mjs';
import {launchBrowser} from './browser-launch.mjs';
import {startDispatchApp} from './triage-app.mjs';
import {verifyReturnDestinations} from './triage-auth.mjs';
import {workbenchLink} from './navigation.mjs';
const output='.artifacts/triage-review';await mkdir(output,{recursive:true});
const evidence={candidate:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),business:'Cedar Dispatch',caption:'Synthetic business; real local capture and owner actions.',captures:[],checks:[]};
async function journey(width) {
 const worker=await startTestWorker(15482),origin=worker.origin;let browser,application;
 const checked=name=>evidence.checks.push({width,name});
try {
 const cookie=await signIn(origin);await chooseLocalAgentPolicy(origin,cookie);
 async function api(path,method='GET',value){const response=await fetch(origin+path,{method,headers:{Cookie:cookie,Origin:origin,Connection:'close',...value?{'Content-Type':'application/json'}:{}},...value?{body:JSON.stringify(value)}:{}});assert.ok(response.ok,`${method} ${path}: ${response.status}`);return path==='/api/archive'?archiveProjection(response):response.json();}
 browser=await launchBrowser();const context=await browser.newContext({viewport:{width,height:900},permissions:['clipboard-read','clipboard-write']});
 await context.addCookies([{name:cookie.split('=')[0],value:cookie.slice(cookie.indexOf('=')+1),url:origin}]);
 const page=await context.newPage(),pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));page.setDefaultTimeout(15000);
 async function capture(scenario,width,assertLayout=true){
  await page.setViewportSize({width,height:900});if(assertLayout)assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`${scenario} overflow`);
  const grouping=scenario.startsWith('grouping-'),rule=scenario.startsWith('grouping-rule-');
  if(grouping){const target=rule?page.getByRole('heading',{name:'Project grouping rules',exact:true}):page.locator('article[aria-label="Grouping proposal review"] h3').first();if(await target.isVisible())await target.evaluate(element=>element.scrollIntoView({block:'start'}));else{const empty=page.getByRole('heading',{name:'Agent grouping proposals',exact:true});if(await empty.isVisible())await empty.evaluate(element=>element.scrollIntoView({block:'start'}));}}
  const shot=async name=>{const path=`${name}-${width}.jpg`;const archive=scenario==='private-archive',target=archive?page.getByRole('heading',{name:'Archive and restore',exact:true}).locator('..'):page;await target.screenshot({path:output+'/'+path,type:'jpeg',quality:85,...archive?{}:{fullPage:!grouping&&!scenario.startsWith('operator-')&&!['offline-workspace','unavailable-workspace','unavailable-issue','stale-offline-issue','reconnected-issue'].includes(scenario)},mask:[page.locator('.secret-key, input[type="password"], [data-secret], pre[aria-label="SDK init"], pre[aria-label="Browser helper init"], pre[aria-label="Sentry DSN"]')]});evidence.captures.push({scenario:name,width,path});};
  await shot(scenario);
  if(scenario==='grouping-proposal-proposed'||scenario==='grouping-proposal-approved'){const headings=page.locator('article[aria-label="Grouping proposal review"] .grouping-explanation h4');for(let index=0;index<await headings.count();index++){await headings.nth(index).evaluate(element=>element.scrollIntoView({block:'start'}));await shot(`${scenario}-effect-${index+1}`);}
   const action=scenario==='grouping-proposal-approved'?page.getByRole('heading',{name:'Review exact moves',exact:true}):page.getByRole('button',{name:'Approve proposal and open preview',exact:true});await action.evaluate(element=>element.scrollIntoView({block:'start'}));await shot(`${scenario}-decision`);}
 }

 {
  const visitor=await browser.newContext({viewport:{width,height:900}}),lobby=await visitor.newPage();
  lobby.on('pageerror',error=>pageErrors.push(error.message));await lobby.goto(origin+'/');
  assert.equal(await lobby.locator('html').getAttribute('data-state'),'unclaimed');
  assert.equal(await lobby.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Lobby overflow');
  assert.deepEqual((await new AxeBuilder({page:lobby}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item=>item.id),[]);
  const setup=lobby.getByRole('link',{name:'Finish setup',exact:true});assert.equal(await setup.getAttribute('href'),'/setup');
  await setup.click();
  if(width===1440)await expect(lobby.locator('a[href*="/auth/dev/enter"],a[href*="/auth/one-click"]')).toHaveCount(0);
  // Owner setup keeps its return destination after explicitly opening the owner gate.
  await openGate(visitor,origin);await lobby.reload();await assertSignInForm(lobby,'/setup');
  await visitor.close();checked('Visitor unclaimed Lobby fits, passes axe and Finish setup leads to owner sign-in preserving /setup');
 }
 const project=await api('/api/projects','POST',{id:'cedar',name:'Cedar Dispatch'});
 await page.goto(origin+'/projects/cedar/issues');const emptyIssues=page.locator('main .empty-state');await emptyIssues.getByRole('heading').waitFor();
 if(width===390)await page.getByRole('button',{name:/^Menu/}).click();
 await capture('owner-name',width);
 assert.equal(await page.locator('.team p').innerText(),'Test owner');
 if(width===390)await page.getByRole('button',{name:/^Menu/}).click();
 await capture('waiting',width);
 await emptyIssues.getByRole('button').click();await page.waitForURL(origin+'/projects/cedar/capture');assert.equal(await page.locator('.right').count(),0);
 await page.getByRole('button',{name:'Register your first release',exact:true}).click();
 await registerReleaseAndReturn({page,origin,project:'cedar',name:'autumn-deliveries',build:'dispatch-a',api,capture:scenario=>capture(scenario,width)});
 const snippet=await page.getByLabel('SDK init',{exact:true}).innerText();assert.ok(snippet.includes(JSON.stringify(origin)));assert.ok(!snippet.includes('location.origin'));
 application=await startDispatchApp({endpoint:origin,project:'cedar',ingestKey:project.ingestKey,release:'autumn-deliveries',build:'dispatch-a',debugId:'dispatch-map'});
 await page.getByLabel('Your website address',{exact:true}).fill(application.origin);await page.getByRole('button',{name:'Allow website',exact:true}).click();await page.getByRole('status').filter({hasText:'Saved:'}).waitFor();
 const appPage=await context.newPage();async function throwInApp(){await appPage.goto(application.origin);await appPage.getByRole('button',{name:'Prepare delivery'}).click();await appPage.waitForFunction(()=>window.captureOutcome?.outcome==='accepted');return appPage.evaluate(()=>window.captureOutcome);}
 const admitted=await throwInApp();assert.ok(admitted.issue);checked('Real minified application throws and capture crosses a second loopback origin');
 const issuePath='/projects/cedar/issues/'+admitted.issue;
 await (await workbenchLink(page,'Issues',false)).click();await page.locator('.unseen-issue').waitFor();
 const row=page.locator('tbody tr').first();assert.match(await row.innerText(),/New/);await row.getByRole('link').click();await page.locator('.missing-map').waitFor();assert.equal(await page.locator('.missing-map').count(),1);
 await page.getByRole('button',{name:'Upload map',exact:true}).click();await page.getByLabel('Bundle debug ID',{exact:true}).waitFor();assert.equal(await page.getByLabel('Bundle debug ID',{exact:true}).inputValue(),'dispatch-map');
 await page.getByLabel('Source map file · max 256 KiB',{exact:true}).setInputFiles({name:'dispatch.js.map',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(application.map))});
 await page.getByRole('button',{name:'Upload matching map',exact:true}).click();await page.getByRole('status').filter({hasText:'Source map uploaded'}).waitFor();
 await capture('map-upload',width);
 await page.getByRole('button',{name:'Return to issue',exact:true}).click();await page.locator('.mapped-frame').first().waitFor();
 const packet=await api('/api/projects/cedar/issues/'+admitted.issue+'/packet');assert.equal(packet.events[0].currentLookup[0].original.line,application.originalLine);const coordinate=packet.events[0].currentLookup[0].original;
 assert.equal(await page.locator('.frame-coordinate').first().innerText(),`${coordinate.file}:${coordinate.line}:${coordinate.column}`);
 assert.equal(await page.locator('.missing-map').count(),0);checked('Contextual map upload yields actual original path, line and column as first stack fact');
 if(width===1440){
  await page.getByRole('button',{name:'Details: Evidence summary',exact:true}).click();
  const summary=page.getByRole('dialog',{name:'Evidence summary',exact:true});
  await expect(summary).toContainText(packet.issue.short_id);await expect(summary).toContainText(packet.issue.title);
  assert.doesNotMatch(await summary.innerText(),/\b[0-9a-f]{24,}\b|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|js-frame-v1|spool\.alert\.v1|CREATE TABLE|\{\s*"/i);
  for(const screen of [1440,390]){await page.setViewportSize({width:screen,height:900});await summary.screenshot({path:output+`/evidence-summary-${screen}.png`});}await page.setViewportSize({width,height:900});
  await page.getByRole('button',{name:'Close details',exact:true}).click();
 }
 {await capture('mapped-issue',width);const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.deepEqual(audit.violations.map(item=>item.id),[]);}
 await page.getByRole('button',{name:'Copy link',exact:true}).click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),origin+issuePath);
 await page.reload();await page.locator('.mapped-frame').first().waitFor();assert.equal(new URL(page.url()).pathname,issuePath);
 await page.getByRole('link',{name:'All issues',exact:true}).click();await page.goBack();await page.locator('.mapped-frame').first().waitFor();await page.goForward();await page.getByRole('heading',{name:'Issues',exact:true}).last().waitFor();await page.waitForLoadState('networkidle');assert.equal(await page.locator('.unseen-issue').count(),0);
 await page.goto(origin+issuePath);const details=page.getByRole('button',{name:'Details: Issue and source evidence',exact:true});await details.click();await page.getByRole('dialog').waitFor();assert.ok(await page.getByRole('dialog').evaluate(dialog=>dialog.contains(document.activeElement)));await page.keyboard.press('Shift+Tab');assert.ok(await page.getByRole('dialog').evaluate(dialog=>dialog.contains(document.activeElement)));await page.keyboard.press('Escape');assert.equal(await details.evaluate(button=>document.activeElement===button),true);checked('Copy destination, refresh, history, viewed count and Details focus/Escape');
 await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('resolved');await page.getByText('Reopens the next time this error happens, in any release.').waitFor();await capture('resolve-choice',width);await page.getByRole('button',{name:'Confirm resolve',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.state-chip')?.textContent==='Resolved');
 await api('/api/projects/cedar/releases','POST',{name:'winter-deliveries',build:'dispatch-b'});await api('/api/projects/cedar/artifacts','POST',{release:'winter-deliveries',build:'dispatch-b',debugId:'dispatch-map',map:application.map});application.setRelease('winter-deliveries','dispatch-b');const regressed=await throwInApp();assert.equal(regressed.issue,admitted.issue);
 application.setRelease('autumn-deliveries','dispatch-a');assert.equal((await throwInApp()).issue,admitted.issue);
 await appPage.evaluate(()=>{window.captureOutcome=null;});await appPage.getByRole('button',{name:'Track delivery'}).click();await appPage.waitForFunction(()=>window.captureOutcome?.outcome==='accepted');assert.notEqual((await appPage.evaluate(()=>window.captureOutcome)).issue,admitted.issue);
 await page.getByRole('link',{name:'All issues',exact:true}).click();await page.getByText('Regressed in winter-deliveries',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelectorAll('.unseen-issue').length===2);assert.equal(await page.locator('.unseen-issue').count(),2);assert.ok((await page.locator('tbody tr').first().innerText()).includes('Regressed in winter-deliveries'));
 await capture('regression-priority',width);
 await page.locator('tbody tr').first().getByRole('link').click();await page.getByText('Regressed in winter-deliveries',{exact:true}).waitFor();checked('Resolved issue recurs in next release; late older release does not replace regression identity');
 // Check drafts across destinations without relying on browser refresh persistence.
 await (await workbenchLink(page,'Releases')).click();await page.getByLabel('Release name',{exact:true}).fill('spring-deliveries');await (await workbenchLink(page,'Capture')).click();await (await workbenchLink(page,'Releases')).click();assert.equal(await page.getByLabel('Release name',{exact:true}).inputValue(),'spring-deliveries');

 // Open the actual browser download, including its verified closing hashes.
 await (await workbenchLink(page,'Settings')).click();
 const settingsNavigation=page.getByRole('navigation',{name:'Settings sections'});
 await settingsNavigation.getByRole('link',{name:'Projects & keys',exact:true}).click();
 if(width===1440){
  const keyProof=async(name,target)=>{for(const screen of [1440,390]){await page.setViewportSize({width:screen,height:900});await target.scrollIntoViewIfNeeded();await target.screenshot({path:output+`/${name}-${screen}.png`,mask:[target.locator('[data-secret]')]});}await page.setViewportSize({width,height:900});};
  await expect(page.getByRole('heading',{name:'Project keys',exact:true})).toBeVisible();
  await keyProof('project-keys',page.getByRole('heading',{name:'Project keys',exact:true}).locator('..'));
  await expect(page.getByRole('heading',{name:'Who can use Spool?',exact:true})).toBeHidden();
  const created=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/projects/cedar/keys'&&response.request().method()==='POST');
  await page.getByLabel('New key name',{exact:true}).fill('synthetic-spool-1 deploy');await page.getByRole('button',{name:'Create deploy key',exact:true}).click();const createdResponse=await created;assert.equal(createdResponse.status(),201);
  const {hash:createdHash}=await createdResponse.json();
  await keyProof('key-issued',page.getByRole('dialog',{name:'New project key',exact:true}));
  const listedKeys=await api('/api/projects/cedar/keys');assert.equal(listedKeys.find(row=>row.hash===createdHash).last_used,null);assert.equal(typeof listedKeys.find(row=>row.kind==='ingest').last_used,'number','the key used by the live application has an actual last-use time');
  await page.getByRole('button',{name:"I've saved it",exact:true}).click();
  const key=page.locator(`.key-row[data-key-hash="${createdHash}"]`);await key.getByRole('button',{name:'Details: Project key',exact:true}).click();
  const keyDialog=page.getByRole('dialog',{name:'Project key',exact:true});
  await keyDialog.getByLabel('Key name',{exact:true}).fill('synthetic-spool-2 deploy');await keyDialog.getByRole('button',{name:'Save key name',exact:true}).click();
  await expect(key).toContainText('synthetic-spool-2 deploy');
  await keyDialog.getByRole('button',{name:'Revoke key',exact:true}).click();
  assert.equal((await api('/api/projects/cedar/keys')).find(row=>row.hash===createdHash).revoked,null,'opening the consequence confirmation does not revoke');
  await keyDialog.getByRole('button',{name:'Keep key',exact:true}).click();
  await keyDialog.getByRole('button',{name:'Revoke key',exact:true}).click();
  await keyProof('key-revoke',keyDialog);
  await keyDialog.getByRole('button',{name:'Confirm revoke',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Project key',exact:true})).toContainText('Revoked');
  assert.equal((await api('/api/projects/cedar/keys')).find(row=>row.kind==='ingest').revoked,null,'Revoking the created deploy key preserves the ingest key for later capture');
  await page.getByRole('button',{name:'Close details',exact:true}).click();
  const projectsAddress=page.url();await page.reload();await expect(page.getByRole('heading',{name:'Project keys',exact:true})).toBeVisible();assert.equal(page.url(),projectsAddress);
 }
 await capture('settings-projects',width);
 await settingsNavigation.getByRole('link',{name:'Data & archive',exact:true}).click();
 await page.getByRole('heading',{name:'Archive and restore',exact:true}).waitFor();
 if(width===1440){
  await expect(page.getByRole('heading',{name:'Project keys',exact:true})).toBeHidden();
  await page.goBack();await expect(page.getByRole('heading',{name:'Project keys',exact:true})).toBeVisible();
  await page.goForward();await expect(page.getByRole('heading',{name:'Archive and restore',exact:true})).toBeVisible();
  // Links published before the split select the section holding the original target.
  await page.goto(origin+'/projects/cedar/settings#slack-destinations');
  if(!await page.locator('#settings-alerts > details').evaluate(element=>element.open))await page.locator('#settings-alerts > details > summary').click();await expect(page.getByRole('region',{name:'Slack destinations',exact:true})).toBeVisible();
  await expect(settingsNavigation.getByRole('link',{name:'Alerts & integrations',exact:true})).toHaveAttribute('aria-current','page');
  await page.goto(origin+'/projects/cedar/settings#reports-configuration-title');
  await expect(page.getByRole('heading',{name:'Reports, dashboards and query tables',exact:true})).toBeVisible();
  await settingsNavigation.getByRole('link',{name:'Data & archive',exact:true}).click();
 }
 await capture('settings-data',width);
 const beforeDownload=await archiveProjection(await fetch(origin+'/api/archive',{headers:{Cookie:cookie}}));
 const download=await downloadBrowserArchive(page,origin,{exerciseRecovery:width===1440});
 assert.equal(await download.failure(),null);assert.match(download.suggestedFilename(),/^spool-private-archive-\d{4}-\d{2}-\d{2}\.jsonl$/);
 const downloaded=await archiveProjection(new Response(await readFile(await download.path())));
 assert.deepEqual(downloaded.data,beforeDownload.data,'browser file carries every retained product row');
 assert.ok(downloaded.data.events.some(event=>event.id===admitted.eventId),'actual captured event travels');
 assert.ok(downloaded.data.issues.some(issue=>issue.id===admitted.issue),'actual triaged issue travels');
 const privateMap=downloaded.data.artifacts.find(map=>map.release==='autumn-deliveries'&&map.debug==='dispatch-map');
 assert.ok(privateMap,'uploaded private map travels');assert.deepEqual(JSON.parse(privateMap.payload),application.map,'private source bytes survive the download');
 for(const credential of [project.ingestKey,cookie.slice(cookie.indexOf('=')+1)])assert.equal(downloaded.text.includes(credential),false,'active credential bytes never travel');
 for(const table of ['credentials','sessions','oa_sessions','oa_operators'])assert.equal(Object.hasOwn(downloaded.data,table),false,'private authority is excluded');
 if(width===1440){
  await page.getByLabel('Archive to restore · max 16 MiB',{exact:true}).setInputFiles({name:'synthetic-spool-archive.jsonl',mimeType:'application/x-ndjson',buffer:Buffer.from(downloaded.text)});
  await page.getByRole('button',{name:'Details: Archive preview',exact:true}).click();
  const preview=page.getByRole('dialog',{name:'Archive preview',exact:true});
  assert.doesNotMatch(await preview.innerText(),/CREATE TABLE|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\{\s*"|oa_sessions|event_identities/i);
  await expect(preview).toContainText(String(downloaded.data.projects.length));
  await expect(preview).toContainText(/unavailable.*contains data/i);await expect(preview).toContainText(/sessions.*excluded/i);
  const raw=page.waitForEvent('download');await preview.getByRole('button',{name:'Download raw manifest',exact:true}).click();
  assert.deepEqual(JSON.parse(await readFile(await(await raw).path(),'utf8')),JSON.parse(downloaded.text.split('\n')[0]));
  for(const screen of [1440,390]){await page.setViewportSize({width:screen,height:900});await preview.screenshot({path:output+`/archive-preview-${screen}.png`});}await page.setViewportSize({width,height:900});
  await page.getByRole('button',{name:'Close details',exact:true}).click();
 }
 const destination=await startTestWorker(15483);
 try{
  const destinationCookie=await signIn(destination.origin);
  const headers={Cookie:destinationCookie,Origin:destination.origin,Connection:'close'};
  if(width===1440)await damagedRestoreUI(browser,destination.origin,destinationCookie,downloaded.text,output);
  const restored=await fetch(destination.origin+'/api/restore',{method:'POST',headers:{...headers,'Content-Type':'application/x-ndjson','X-Confirm-Restore':'yes'},body:downloaded.text});
  const restoreResult=await restored.json();assert.equal(restored.status,200,'the actual browser file restores into an independent empty installation: '+(restoreResult.error??'confirmed'));
  assert.deepEqual((await archiveProjection(await fetch(destination.origin+'/api/archive',{headers}))).data,downloaded.data,'every downloaded product row and private map restores unchanged');
  if(width===1440)await erasedRestoreUI(browser,destination.origin,destinationCookie,downloaded.text,output);
 }finally{await destination.stop();}
 await page.getByRole('button',{name:'Download private archive',exact:true}).scrollIntoViewIfNeeded();await capture('private-archive',width);
 checked('Populated browser download verifies integrity, whole product equality, private source maps and credential exclusions');

 if(width===1440) {
  const destination=issuePath+'?context=synthetic-spool-1';
  const recoveryScreens=async name=>{for(const screen of [1440,390]){await page.evaluate(()=>scrollTo(0,0));await capture(name,screen);}await page.setViewportSize({width,height:900});};
  // The document loads online; its first workspace read meets an actual offline browser.
  let openRead;const opening=new Promise(resolve=>{openRead=resolve});
  await page.route(origin+'/api/projects',async route=>{await opening;await context.setOffline(true);await route.continue();});
  await page.goto(origin+destination);
  await expect(page.getByRole('heading',{name:'Opening your workspace',exact:true})).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Checking your session');openRead();
  await expect(page.getByRole('heading',{name:'Your workspace is unavailable',exact:true})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(/offline/i);
  assert.equal(await page.locator('.issue').count(),0,'an unread issue is never presented as retained evidence');
  assert.equal(new URL(page.url()).pathname+new URL(page.url()).search,destination);
  await recoveryScreens('offline-workspace');
  await context.setOffline(false);await page.unroute(origin+'/api/projects');
  await page.getByRole('button',{name:'Try again',exact:true}).click();await page.locator('.mapped-frame').first().waitFor();
  assert.equal(new URL(page.url()).pathname,issuePath,'recovery preserves the requested issue');
  assert.equal(new URL(page.url()).searchParams.get('context'),'synthetic-spool-1');
  await page.route(origin+'/api/projects',route=>route.fulfill({status:503,contentType:'text/plain',body:'Unavailable'}));
  await page.reload();await expect(page.getByRole('alert')).toContainText(/unavailable/i);
  await recoveryScreens('unavailable-workspace');
  // Turning a route off drops a request the browser is holding at that moment, so the page settles first.
  await page.waitForLoadState('networkidle');await page.unroute(origin+'/api/projects');await page.getByRole('button',{name:'Try again',exact:true}).click();
  await page.locator('.mapped-frame').first().waitFor();await page.getByLabel('Comment',{exact:true}).waitFor();await page.waitForLoadState('networkidle');
  const packetUrl=origin+'/api/projects/cedar/issues/'+admitted.issue+'/packet';
  await page.route(packetUrl,route=>route.fulfill({status:503,contentType:'text/plain',body:'Unavailable'}));
  await page.reload();await expect(page.getByRole('heading',{name:'Issue evidence unavailable',exact:true})).toBeVisible();
  await expect(page.getByRole('alert').filter({hasText:'Evidence unavailable.'})).toContainText(/unavailable/i);
  assert.equal(await page.locator('.issue').count(),0);await recoveryScreens('unavailable-issue');
  await page.waitForLoadState('networkidle');await page.unroute(packetUrl);await page.getByRole('button',{name:'Retry evidence',exact:true}).click();
  await page.locator('.mapped-frame').first().waitFor();await page.getByLabel('Comment',{exact:true}).waitFor();await page.waitForLoadState('networkidle');
  await page.waitForURL(url=>url.searchParams.has('event')&&url.searchParams.has('occurrence'));
  const retainedDestination=page.url(),retainedIssues=await api('/api/projects/cedar/issues');
  const draft='synthetic-spool-1 unsent investigation';
  const comment=page.getByLabel('Comment',{exact:true});await comment.fill(draft);await comment.focus();
  const writes=[];const watch=request=>{if(request.method()!=='GET')writes.push(request.method()+' '+new URL(request.url()).pathname)};
  context.on('request',watch);
  await context.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const stale=page.getByRole('alert').filter({hasText:'Retained information is stale.'});
  await expect(stale).toContainText(/offline/i);
  await expect(page.locator('.mapped-frame').first()).toBeVisible();await expect(comment).toHaveValue(draft);await expect(comment).toBeFocused();
  assert.equal(page.url(),retainedDestination,'the selected event and occurrence stay in the destination');
  assert.deepEqual((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item=>item.id),[]);
  await recoveryScreens('stale-offline-issue');
  await context.setOffline(false);await stale.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(stale).toHaveCount(0);await expect(comment).toHaveValue(draft);
  // A server outage of only the packet also marks the retained issue stale.
  await page.route(packetUrl,route=>route.fulfill({status:503,contentType:'text/plain',body:'Unavailable'}));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(stale).toContainText(/unavailable/i);
  await expect(page.locator('.mapped-frame').first()).toBeVisible();await expect(comment).toHaveValue(draft);
  await page.unroute(packetUrl);await stale.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(stale).toHaveCount(0);await expect(comment).toHaveValue(draft);
  await recoveryScreens('reconnected-issue');context.off('request',watch);
  assert.deepEqual(writes,[],'offline reads and recovery never queue or replay a write');
  assert.deepEqual(await api('/api/projects/cedar/issues'),retainedIssues,'offline reads and recovery leave all captured issue state unchanged');
  assert.equal((await api('/api/projects/cedar/issues/'+admitted.issue+'/discussion')).comments.some(row=>row.body===draft),false,'the draft stays unsent');
  checked('Offline and unavailable initial reads recover; retained issue evidence is stale, keeps destination, drafts and focus, and clears after a successful refresh without writes');
 }

 await verifyReturnDestinations(origin,issuePath,cookie);
 const expiredCookie=await signIn(origin,{bootstrap:false});const expired=await browser.newContext({viewport:{width,height:900}}),expiredPage=await expired.newPage();await expired.addCookies([{name:expiredCookie.split('=')[0],value:expiredCookie.slice(expiredCookie.indexOf('=')+1),url:origin}]);await expiredPage.goto(origin+issuePath);await expiredPage.locator('.issue').waitFor();await expiredPage.waitForLoadState('networkidle');// The issue re-reads on return to the tab; a window focus is that return.
 await expiredPage.evaluate(()=>fetch('/auth/signout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}));const packetAfterSignOut=expiredPage.waitForResponse(response=>response.url().endsWith('/packet'),{timeout:30000});await expiredPage.evaluate(()=>window.dispatchEvent(new Event('focus')));await packetAfterSignOut;await expiredPage.getByRole('link',{name:'Sign in again'}).waitFor();assert.ok((await expiredPage.getByRole('link',{name:'Sign in again'}).getAttribute('href')).includes(encodeURIComponent(issuePath)));await expired.close();checked('Hostile return destinations rejected and expired API session keeps requested issue');
 {const missingResponse=await page.goto(origin+'/unknown/page');assert.equal(missingResponse.status(),404);await page.getByRole('heading',{name:'This page is unavailable',exact:true}).waitFor();await capture('not-found',width);await page.getByRole('link',{name:'Back to issues',exact:true}).click();}
 assert.equal(pageErrors.length===0,true,'Owner-page errors occurred (details redacted)');checked('Styled direct-navigation 404, both widths, no owner-page errors or horizontal overflow');
 const diagnostics=await api('/api/projects','POST',{id:'synthetic-spool-1',name:'Synthetic item diagnostics'}),dsn=new URL(diagnostics.dsn);
 const diagnosticItems=[['statsd','synthetic-spool-1:1|c'],['statsd','synthetic-spool-2:1|c'],['synthetic-spool-3','{}'],['synthetic-spool-4','{}'],['synthetic-spool-5','{}'],['event',JSON.stringify({event_id:'7'.repeat(32),release:'synthetic-spool-1',message:'Synthetic diagnostic companion error'})]];
 const diagnosticWire='{}\n'+diagnosticItems.map(([type,body])=>JSON.stringify({type,length:Buffer.byteLength(body)})+'\n'+body).join('\n');
 const diagnosed=await fetch(origin+'/api'+dsn.pathname+'/envelope/?sentry_key='+dsn.username+'&sentry_version=7',{method:'POST',body:diagnosticWire});assert.equal(diagnosed.status,200);
 await page.goto(origin+'/projects/synthetic-spool-1/capture');await page.getByText('Unsupported statsd items',{exact:true}).waitFor();
 const receipts=page.locator('.capture-accounting');
 if(width===1440){
  for(const [name,quantity] of [['Unsupported statsd items','2'],['Unsupported unknown items','3'],['Events received','1']]){
   const row=receipts.locator('dl > div').filter({has:page.getByText(name,{exact:true})});assert.equal(await row.locator('dd').innerText(),quantity,`${name} shows its independent item count`);
  }
  assert.equal(await receipts.locator('dt,dd').evaluateAll(elements=>elements.every(element=>parseFloat(getComputedStyle(element).fontSize)>=13)),true);
  assert.deepEqual((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item=>item.id),[]);
 }
 await capture('capture-item-diagnostics',width);checked('Capture receipts name statsd and unknown item counts separately from the accepted companion error');

 if(width===1440) {
  await page.goto(origin+'/projects/cedar/capture');await page.getByLabel('Project ingest key',{exact:true}).fill(project.ingestKey);
  const beforeProof=await api('/api/projects/cedar/issues');
  const proof=page.waitForResponse(response=>response.url()===origin+'/api/projects/cedar/intake-proof'&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Verify intake quietly',exact:true}).click();
  assert.equal((await (await proof).json()).outcome,'verified');
  await expect(page.locator('#test-capture [role="status"]').filter({hasText:'Intake verified'})).toBeVisible();
  assert.deepEqual(await api('/api/projects/cedar/issues'),beforeProof);
  for(const screen of [1440,390])await capture('capture-intake-proof',screen,screen===1440);await page.setViewportSize({width,height:900});
  // The UI sends a real native envelope. Replay its same message and exact
  // frames as an ordinary TypeError to isolate the test marker's grouping.
  const sent=page.waitForResponse(response=>response.url()===origin+'/api/ingest/cedar'&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Send the test error again',exact:true}).click();const response=await sent,event=response.request().postDataJSON(),test=await response.json();assert.equal(test.outcome,'accepted');
  const ingest=async value=>{const response=await fetch(origin+'/api/ingest/cedar',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+project.ingestKey,'Content-Type':'application/json'},body:JSON.stringify(value)});assert.equal(response.status,201);return response.json();};
  const real=await ingest({...event,eventId:crypto.randomUUID(),type:'TypeError',environment:'production'});assert.notEqual(test.issue,real.issue,'a test never joins the real issue with the same message and frames');
  const repeated=page.waitForResponse(response=>response.url()===origin+'/api/ingest/cedar'&&response.request().method()==='POST');await page.getByRole('button',{name:'Send the test error again',exact:true}).click();assert.equal((await (await repeated).json()).issue,test.issue);
  await expect(page.locator('#test-capture [role="status"]').filter({hasText:'Test error received.'})).toBeVisible();
  for(const screen of [1440,390])await capture('capture-test-result',screen,screen===1440);await page.setViewportSize({width,height:900});
  // The new-key dialog and Capture share the same ordinary sample location.
  await page.getByRole('button',{name:'Create ingest key',exact:true}).click();
  const setupSample=page.waitForResponse(response=>response.url()===origin+'/api/ingest/cedar'&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Send test error',exact:true}).click();assert.equal((await(await setupSample).json()).issue,test.issue,'the new-key sample groups with Capture');
  await page.goto(origin+'/projects/cedar/issues/'+test.issue);
  await expect(page.getByRole('combobox',{name:'Resolution',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Resolve',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Resolution',exact:true})).toHaveValue('plain');
  for(const screen of [1440,390])await capture('issue-resolution-preset',screen,screen===1440);await page.setViewportSize({width,height:900});
  await page.getByRole('button',{name:'Confirm resolve',exact:true}).click();
  await expect(page.locator('.issue-status .state-chip')).toHaveText('Resolved');
  await page.getByLabel('Project ingest key',{exact:true}).fill(project.ingestKey);
  const returned=page.waitForResponse(response=>response.url()===origin+'/api/ingest/cedar'&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Send the test error again',exact:true}).click();assert.equal((await(await returned).json()).issue,test.issue,'the resolved sample returns to the original issue');
  await expect(page.locator('.issue-status')).toContainText('Regressed');
  const fresh=await api('/api/projects','POST',{id:'synthetic-spool-capture',name:'Synthetic capture project'});
  await page.goto(origin+'/projects/'+fresh.id+'/capture');
  await page.getByLabel('Project ingest key',{exact:true}).fill('synthetic-spool-invalid');
  await expect(page.getByRole('button',{name:'Send the test error again',exact:true})).toBeEnabled();
  const refused=page.waitForResponse(response=>response.url()===origin+'/api/ingest/'+fresh.id&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Send the test error again',exact:true}).click();assert.equal((await(await refused).json()).reason,'invalid_ingest_key');
  await expect(page.getByRole('button',{name:'Retry exact event',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Create a new key',exact:true})).toBeVisible();
  for(const screen of [1440,390])await capture('invalid-test-key',screen,screen===1440);await page.setViewportSize({width,height:900});
  await page.getByRole('link',{name:'Create a new key',exact:true}).click();await expect(page.getByRole('heading',{name:'Project keys',exact:true})).toBeVisible();
  await page.goto(origin+'/projects/'+fresh.id+'/capture');await page.getByLabel('Project ingest key',{exact:true}).fill(fresh.ingestKey);
  const accepted=page.waitForResponse(response=>response.url()===origin+'/api/ingest/'+fresh.id&&response.request().method()==='POST');await page.getByRole('button',{name:'Send the test error again',exact:true}).click();assert.equal((await(await accepted).json()).outcome,'accepted');
  assert.equal((await api('/api/projects/'+fresh.id+'/releases')).length,1,'Capture registers the sample release on a new project');
  const issues=await api('/api/projects/cedar/issues'),testIssue=issues.find(row=>row.id===test.issue),realIssue=issues.find(row=>row.id===real.issue);
  assert.match(testIssue.title,/test/i,'the test is identified in its title');assert.equal(testIssue.count,4,'repeat test captures stay in their own issue');assert.equal(realIssue.count,1,'test captures do not increment the real issue');assert.equal(realIssue.title,'TypeError: '+event.message,'ordinary ingestion keeps the real error title');
  await page.goto(origin+'/projects/cedar/issues');await page.getByRole('link',{name:testIssue.title,exact:true}).waitFor();
  for(const screen of [1440,390])await capture('test-issue-list',screen,screen===1440);await page.setViewportSize({width,height:900});
  await page.getByRole('link',{name:testIssue.title,exact:true}).click();await page.getByRole('heading',{name:testIssue.title,exact:true}).waitFor();
  await expect(page.locator('.issue .callout').filter({hasText:/Spool.*sample/i})).toBeVisible();
  assert.ok((await page.locator('.frame-source').allTextContents()).every(label=>/sample/i.test(label)),'built-in frames identify their sample source');
  assert.equal(await page.locator('.missing-map').count(),0,'sample evidence never requests a debug ID or map upload');
  assert.equal(await page.getByRole('button',{name:'Upload map',exact:true}).count(),0,'sample evidence offers no map upload');
  await expect(page.locator('.execution')).toBeVisible();
  assert.equal(await page.getByRole('button',{name:'Record reproducer',exact:true}).count(),0,'sample evidence offers no reproducer');
  for(const screen of [1440,390])await capture('test-issue-detail',screen,screen===1440);await page.setViewportSize({width,height:900});
  const packet=await api('/api/projects/cedar/issues/'+real.issue+'/packet');assert.equal(packet.events.length,1);assert.ok(packet.events.every(row=>row.event.type==='TypeError'),'the real issue contains only ordinary errors');
  await page.goto(origin+'/projects/cedar/issues/'+real.issue);await page.locator('.missing-map').waitFor();
  await expect(page.getByRole('button',{name:'Record reproducer',exact:true})).toBeVisible();
  assert.equal(await page.locator('.issue .callout').filter({hasText:/Spool.*sample/i}).count(),0,'ordinary app errors retain their own source guidance');
  // A server that runs its files as written has no map to upload, and a burst the SDK held back still shows its size.
  await api('/api/projects/'+fresh.id+'/releases','POST',{name:'1.0.0',build:'local'});
  const served=await fetch(origin+'/api/ingest/'+fresh.id,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+fresh.ingestKey},body:JSON.stringify({version:1,eventId:crypto.randomUUID(),release:'1.0.0',build:'local',environment:'production',type:'TypeError',message:'Cannot read the price',dropped:28,frames:[{file:'file:///srv/shop/server/quote.mjs',line:12,column:8,function:'quote'},{file:'node:internal/process/task_queues',line:105,column:5,function:'processTicksAndRejections'}]})}).then(response=>response.json());assert.equal(served.outcome,'accepted');
  await page.goto(origin+'/projects/'+fresh.id+'/issues/'+served.issue);await expect(page.locator('.server-files')).toBeVisible();
  assert.deepEqual(await page.locator('.frame-source').allTextContents(),['Server file','Node.js']);
  assert.equal(await page.getByRole('button',{name:'Upload map',exact:true}).count(),0,'server files as written ask for no map');
  assert.match(await page.locator('.issue-count').innerText(),/^1\s+event\s+28 more not sent$/);
  for(const screen of [1440,390])await capture('server-error',screen,screen===1440);await page.setViewportSize({width,height:900});
  checked('A server error names its own files without asking for a map and shows the repeats the SDK did not send');
  checked('Built-in test capture has sample-labelled evidence without map or reproducer steps, separate grouping and counts, and preserves ordinary app-error guidance');
 }
 await operatorUi({page,api,origin,project:'cedar',issue:admitted.issue,capture:scenario=>capture(scenario,width)});assert.equal(pageErrors.length,0,'No owner-page errors after operator flows');checked('Operator assignment, policy toggle and reviewed correction plus undo use the rendered controls');

}finally{await browser?.close();await application?.stop();await worker.stop();}
}
for(const width of [1440,390])await journey(width);
await writeFile(output+'/manifest.json',JSON.stringify(evidence,null,2));console.log(`Triage public journey passed: ${evidence.checks.length} groups; ${evidence.captures.length} JPG captures at 1440 and 390.`);
