import {queuedEntrypoint} from '@runeditrun/rer/queued-entry';
const queuedExit=await queuedEntrypoint(import.meta.url);if(queuedExit!==null)process.exit(queuedExit);
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,lstat,access,rm,symlink,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {offlineDeployJourney} from './command-deploy.mjs';
import {commandCheckout} from './command-runner.mjs';
import {journeyDiagnostics,finishJourney} from './command-diagnostics.mjs';
import {launchBrowser} from './browser-launch.mjs';
import {testOwner,gate} from './auth.mjs';
import {browserPreviewSession,previewOwnerSession} from './preview-session.mjs';
import {firstProjectJourney} from './setup-journey.mjs';
import {localPasskeyJourney} from './local-passkey.mjs';
import {readArchive,makePart} from '../src/modules/portability/index.mjs';
import {ContentVerifier} from '../src/modules/portability/format.mjs';
const diagnostics=journeyDiagnostics();
let checkout,browser,failure;
try {
 checkout=await commandCheckout(diagnostics);const {root,command,ready}=checkout;
const origin='http://127.0.0.1:15530',previewOrigin='http://127.0.0.1:15531';
const exists=path=>access(resolve(root,path)).then(()=>true,()=>false);
const get=path=>readFile(resolve(root,path),'utf8');
// rer setup writes the checkout's local admission key.
const useCheckoutKey=async()=>{gate.key=/^RER_DEV_KEY=(\S+)$/m.exec(await get('.rer/local/dev-key.env'))[1];};
const put=(path,value)=>writeFile(resolve(root,path),value,{mode:0o600});
 diagnostics.stage('contract');
 assert.equal(await exists('node_modules'),false);assert.equal(await exists('.dev.vars'),false);
 // The public package launcher installs the declared pin before structural check.
 await command(['check','--profile','first-party']);assert.equal(await exists('node_modules'),true);
 const packageText=await get('package.json'),pkg=JSON.parse(packageText);delete pkg.scripts.preview;await put('package.json',JSON.stringify(pkg));assert.notEqual((await command(['check','--profile','first-party'],null)).code,0);await put('package.json',packageText);
 diagnostics.stage('legacy-state');
 await mkdir(resolve(root,'.wrangler/reference'),{recursive:true});await put('.wrangler/reference/preserve.txt','legacy-state-fixture');
 assert.notEqual((await command(['setup','--owner-email',testOwner],null)).code,0);assert.equal(await get('.wrangler/reference/preserve.txt'),'legacy-state-fixture');assert.equal(await exists('.dev.vars'),false);
 diagnostics.stage('linked-settings');
 await rm(resolve(root,'.wrangler/reference'),{recursive:true});await put('linked-settings-fixture.txt','private fixture bytes');await symlink('linked-settings-fixture.txt',resolve(root,'.dev.vars'));
 assert.notEqual((await command(['setup','--owner-email',testOwner],null)).code,0);assert.equal(await get('linked-settings-fixture.txt'),'private fixture bytes');await rm(resolve(root,'.dev.vars'));await rm(resolve(root,'linked-settings-fixture.txt'));
 diagnostics.stage('install');
 await command(['install']);
 diagnostics.stage('failed-build');
 pkg.scripts['build:app']='node -e "process.exit(27)"';await put('package.json',JSON.stringify(pkg));
 assert.notEqual((await command(['setup','--owner-email',testOwner,'--port','15530'],null)).code,0);
 const initialSettings=await get('.dev.vars');assert.equal((await lstat(resolve(root,'.dev.vars'))).mode&0o777,0o600);
 await put('package.json',packageText);
 diagnostics.stage('slow-readiness');
 const adapterText=await get('scripts/installer/local.mjs');
 const delayed=adapterText.replace('const lifecycle = localInstaller({ ...base.hooks,', `const lifecycle = localInstaller({ ...base.hooks,
 health: async (url,signal) => { if (!await import('node:fs/promises').then(fs=>fs.access('.test-readiness-release').then(()=>true,()=>false))) return {ready:false,message:'Readiness held by test'}; return (await import('@runeditrun/rer/local-installer')).defaultHealth(url,signal); },`);
 await put('scripts/installer/local.mjs',delayed);
 const slow=checkout.start(['setup','--owner-email',testOwner,'--port','15530']);
 for(let i=0;i<1200&&!slow.output().includes('Still starting');i++){assert.equal(slow.child.exitCode,null);await new Promise(r=>setTimeout(r,250));}
 assert.ok(slow.output().includes('Still starting'),'slow startup reports diagnostics before success');
 // The diagnostic can precede completion of the production build on a slower
 // host. Wait for the public health door while the fixture's readiness hook
 // still refuses completion; the setup must remain pending throughout.
 let healthy=false;
 for(let i=0;i<240&&!healthy;i++){
  assert.equal(slow.child.exitCode,null,'setup cannot complete before readiness is released');
  healthy=await fetch(origin+'/health',{signal:AbortSignal.timeout(1000)}).then(async response=>{await response.body?.cancel();return response.status===200},()=>false);
  if(!healthy)await new Promise(resolve=>setTimeout(resolve,250));
 }
 assert.equal(healthy,true,'readiness waits on the real application');
 process.kill(slow.child.pid,'SIGINT');assert.equal((await slow.closed).code,130);assert.equal(await fetch(origin+'/health').then(()=>true,()=>false),false,'cancellation stops the real runtime');
 assert.ok((await get('.dev.vars'))===initialSettings,'private settings preserved byte for byte');await put('scripts/installer/local.mjs',adapterText);
 diagnostics.stage('setup');
 await command(['setup','--owner-email',testOwner,'--port','15530']);await useCheckoutKey();
 const generated=parseEnv(initialSettings);for(const file of await readdir(resolve(root,'dist'),{recursive:true})){const path=resolve(root,'dist',file);if((await lstat(path)).isFile()){const bytes=await readFile(path);for(const key of ['SESSION_SECRET','SETUP_TOKEN'])assert.equal(bytes.includes(Buffer.from(generated[key])),false,'private generated secret absent from build');}}
 assert.ok((await get('.dev.vars'))===initialSettings,'private settings preserved byte for byte');assert.equal(await fetch(origin+'/health').then(()=>true,()=>false),false,'setup stops its runtime');
 diagnostics.stage('owner-preservation');
 assert.notEqual((await command(['setup','--owner-email','different@spool.test'],null)).code,0);assert.ok((await get('.dev.vars'))===initialSettings,'private settings preserved byte for byte');
 diagnostics.stage('dev');
 const dev=await ready(['dev','--foreground','--port','15530'],origin);
 assert.notEqual((await command(['reset','--yes'],null)).code,0,'active reset refused');
 diagnostics.stage('desktop-sign-in');
 browser=await launchBrowser();const cookie=await firstProjectJourney(browser,origin,1440);
 const post=(path,value)=>fetch(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(value)});
 assert.equal((await post('/api/projects/journey/releases',{name:'r1',build:'b1'})).status,201);

 const previewCookies=await previewOwnerSession(origin,generated.SESSION_SECRET);
 dev.child.kill('SIGINT');assert.equal((await dev.closed).code,130);assert.equal(await fetch(origin+'/health').then(()=>true,()=>false),false);
 diagnostics.stage('preview');
 const preview=await ready(['preview','--port','15531'],previewOrigin);
 diagnostics.stage('mobile-preview');
 const narrow=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}}),phone=await narrow.newPage();
 await browserPreviewSession(phone,previewOrigin,preview.output(),previewCookies);
 assert.equal((await narrow.request.get(previewOrigin+'/setup',{maxRedirects:0})).headers().location,'/');
 assert.equal(new URL(phone.url()).pathname,'/projects');assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await narrow.close();await browser.close();browser=null;await command(['preview','--stop']);assert.equal((await preview.closed).code,0);
 assert.ok((await get('.dev.vars'))===initialSettings,'requested ports only override runtime settings');
 diagnostics.stage('resume');
 await command(['setup','--owner-email',testOwner]);assert.ok((await get('.dev.vars'))===initialSettings,'resume preserves settings');
 diagnostics.stage('export');
 await mkdir(resolve(root,'exports'),{recursive:true});await command(['export','--output','exports/data.jsonl']);
 const archive=await get('exports/data.jsonl'),records=[];for await(const record of readArchive(new Response(archive).body))records.push(record);
 const manifest=records[0];assert.ok(manifest.tables.find(t=>t.name==='projects').count>0);assert.ok(manifest.excludedTables.includes('credentials'));assert.ok(manifest.excludedTables.includes('oa_operators'));assert.ok(manifest.excludedTables.includes('rer_mail_development_outbox'));
 assert.notEqual((await command(['import','--input','exports/data.jsonl','--yes'],null)).code,0,'nonempty restore refused');
 diagnostics.stage('reset');
 await mkdir(resolve(root,'.rer/deploy'),{recursive:true});await put('.rer/deploy/owner-kept.txt','owner custody');
 assert.notEqual((await command(['reset'],null)).code,0);await command(['reset','--yes']);assert.equal(await exists('.dev.vars'),false);assert.equal(await exists('.wrangler/state'),false);assert.equal(await get('.rer/deploy/owner-kept.txt'),'owner custody');assert.ok((await get('exports/data.jsonl'))===archive,'export preserved byte for byte');
 // Recompute every integrity layer: semantic policy must still refuse unsafe
 // telemetry through the public CLI, proving callbacks reached its worker.
 diagnostics.stage('restore-policy');
 const poisoned=structuredClone(records);const part=poisoned.find(r=>r.kind==='part'&&r.items.some(i=>i.table==='projects'));part.items.find(i=>i.table==='projects').row.name='token=test-spool-private-restore-canary';
 const replaced=await makePart(part.index,part.items);Object.assign(part,replaced);const verifier=new ContentVerifier(poisoned[0]);for(const p of poisoned.filter(r=>r.kind==='part'))for(const item of p.items)verifier.add(item);poisoned.at(-1).contentHash=verifier.digest();await put('exports/unsafe.jsonl',poisoned.map(r=>JSON.stringify(r)).join('\n')+'\n');
 await put('exports/truncated.jsonl',records.slice(0,-1).map(r=>JSON.stringify(r)).join('\n')+'\n');assert.notEqual((await command(['import','--input','exports/truncated.jsonl','--yes'],null)).code,0);
 assert.notEqual((await command(['import','--input','exports/unsafe.jsonl','--yes'],null)).code,0);await command(['import','--input','exports/data.jsonl','--yes']);await command(['export','--output','exports/restored.jsonl']);
 diagnostics.stage('restore');
 const restored=[];for await(const record of readArchive(new Response(await get('exports/restored.jsonl')).body))restored.push(record);// AUDIT-001: the restore appends one attributed fact to the carried safe history,
 // so the re-export keeps every row and object and every original fact, then that fact.
 const items=rs=>rs.filter(r=>r.kind==='part').flatMap(r=>r.items);
 const content=rs=>items(rs).filter(i=>i.kind!=='payload').map(i=>JSON.stringify(i));
 const facts=rs=>Buffer.concat(items(rs).filter(i=>i.kind==='payload'&&i.name==='safe_audit').sort((a,b)=>a.offset-b.offset).map(i=>Buffer.from(i.data,'base64'))).toString('utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line));
 assert.deepEqual(content(restored),content(records),'restore keeps every row and object');
 const carried=facts(records),kept=facts(restored);assert.ok(carried.length>0,'the archive carries safe audit history');
 assert.deepEqual(kept.slice(0,carried.length),carried,'restore keeps the carried audit history');
 assert.deepEqual(kept.slice(carried.length).map(fact=>[fact.action,fact.outcome]),[['archive.restore','succeeded']],'restore appends one attributed fact');
 await command(['setup','--owner-email',testOwner,'--port','15530']);
 diagnostics.stage('deploy-dry-run');
 await offlineDeployJourney(checkout);
 assert.equal(await get('.rer/deploy/owner-kept.txt'),'owner custody');
 diagnostics.stage('fresh-owner');
 await command(['reset','--yes']);await command(['setup','--owner-email',testOwner,'--port','15530']);await useCheckoutKey();
 assert.equal(await fetch(origin+'/health').then(()=>true,()=>false),false,'fresh mobile setup stops its runtime');
 const localhost = 'http://localhost:15530';
 const mobileDev=await ready(['dev','--foreground','--host','localhost','--port','15530'],localhost);browser=await launchBrowser();
 await firstProjectJourney(browser,localhost,390);
 const openUrl=(await get('.rer/local/open-url')).trim();
 await localPasskeyJourney(browser,localhost,openUrl,390);
 const resumedCookies=await previewOwnerSession(localhost,parseEnv(await get('.dev.vars')).SESSION_SECRET);mobileDev.child.kill('SIGINT');assert.equal((await mobileDev.closed).code,130);
 const mobileRestart=await ready(['preview','--port','15531'],previewOrigin);
 const resumed=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}}),resumedPage=await resumed.newPage();
 await browserPreviewSession(resumedPage,previewOrigin,mobileRestart.output(),resumedCookies);assert.equal(new URL(resumedPage.url()).pathname,'/projects');
 const completed=await resumed.request.get(previewOrigin+'/setup',{maxRedirects:0});assert.equal(completed.status(),303);assert.equal(completed.headers().location,'/');
 assert.equal((await (await resumed.request.get(previewOrigin+'/api/projects')).json()).length,1);
 await resumed.close();await browser.close();browser=null;await command(['preview','--stop']);assert.equal((await mobileRestart.closed).code,0);
 diagnostics.stage('complete');
 console.log('Spool README commands passed: fresh-clone package bootstrap and contract omission, frozen install, setup failure/resume and owner preservation, foreground dev/preview, independent fresh setup/form completion and no-JS sign-in at 1440/390, localhost passkey enrollment and sign-in, ordinary owner session in production preview after restart, active reset refusal, validated CLI portability, reset/fresh owner, deploy dry-run.');
}catch(error){failure=diagnostics.failure(error);}finally{await finishJourney(diagnostics,failure,browser,checkout);}
