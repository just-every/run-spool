import {settingsPrerequisiteGuides} from './setup-prerequisites.mjs';
import {queuedEntrypoint} from '@runeditrun/rer/queued-entry';
const queuedExit=await queuedEntrypoint(import.meta.url);if(queuedExit!==null)process.exit(queuedExit);
import assert from 'node:assert/strict';import {emitRuntimeDiagnostic,observeRuntimeFetch} from './runtime-diagnostic.mjs';
import {startTestWorker} from './worker.mjs';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {launchBrowser} from './browser-launch.mjs';
import {signIn,authBindings,testSetupToken,testDevKey} from './auth.mjs';
const deploymentSource='0'.repeat(40);
const worker=await startTestWorker(15468,{RER_DEPLOY_SOURCE:deploymentSource}),origin=worker.origin;
let failure;
// Visitors without an owner session get the shared Lobby at /, using the same native first-project state as /setup.
async function assertLobby(response,claimed=false){assert.equal(response.status,200);const csp=response.headers.get('content-security-policy');assert.ok(csp.includes("default-src 'none'")&&!csp.includes('script-src'));const html=await response.text();const entry=/<a class="btn" href="([^"]+)"/.exec(html);assert.ok(entry);assert.equal(new URL(entry[1],origin).pathname,claimed?'/sign-in':'/setup');assert.ok(!html.includes('<script'));}
let restoreFetch=()=>{};
try{restoreFetch=observeRuntimeFetch();}catch{}
try {
 assert.deepEqual(await (await fetch(origin+'/setup/state')).json(),{state:'unclaimed'});
 const ready=await fetch(origin+'/health');
 assert.equal(ready.status,200);
 assert.equal(ready.headers.get('cache-control'),'no-store');
 const health=await ready.json();
 assert.equal(health.status,'ok');
 assert.equal(health.ok,true);
 assert.equal(health.buildVersion,JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version);
 const sourceRoot=new URL('../',import.meta.url);
 const commit=existsSync(new URL('.git',sourceRoot))?execFileSync('git',['rev-parse','--verify','HEAD'],{cwd:sourceRoot,encoding:'utf8'}).trim():null;
 assert.equal(health.commit,commit,'signed-out health identifies the emitted Worker commit');
 assert.equal(health.deployment.sourceSha,deploymentSource);
 await assertLobby(await fetch(origin+'/',{redirect:'manual'}));
 // The public docs are built from the repository Markdown and served to everyone; unknown pages are 404.
 {
  const docs=await fetch(origin+'/docs');assert.equal(docs.status,200);const html=await docs.text();assert.ok(html.includes('href="/docs/getting-started"')&&!html.includes('<script'));
  for(const path of ['/docs/getting-started','/docs/install']){const page=await fetch(origin+path);assert.equal(page.status,200);await page.body?.cancel();}
  const missing=await fetch(origin+'/docs/missing-page');assert.equal(missing.status,404);await missing.body?.cancel();
  // Framework publication journey: follow the anonymous navigation and every guide anchor.
  // Check usable setup instructions, not exact prose, and compare the article emitted by the public site build.
  const guide=await fetch(origin+'/docs/framework-setup');assert.equal(guide.status,200);const guideHtml=await guide.text();assert.ok(!guideHtml.includes('<script'));
  const head=await fetch(origin+'/docs/framework-setup',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  execFileSync(process.execPath,['node_modules/@runeditrun/rer/bin/rer.mjs','build','--site'],{stdio:'pipe',timeout:120_000});
  const staticHtml=await readFile('dist/site/docs/framework-setup.html','utf8');
  const browser=await launchBrowser();
  try{
   const context=await browser.newContext({viewport:{width:1440,height:900},javaScriptEnabled:false});
   try{
    const page=await context.newPage();await page.goto(origin+'/docs');
    await page.getByRole('navigation',{name:'Docs',exact:true}).getByRole('link',{name:'Framework setup',exact:true}).click();
    assert.equal(new URL(page.url()).pathname,'/docs/framework-setup');
    const article=page.locator('article');
    const sections=[
     ['React and Next.js',/@sentry\/nextjs/,/Sentry\.init/,/NEXT_PUBLIC_SPOOL_DSN/,/VITE_SPOOL_DSN/],
     ['Express',/@sentry\/node/,/setupExpressErrorHandler/,/dsn:\s*process\.env\.SPOOL_DSN/],
     ['Django and FastAPI',/sentry-sdk\[django\]/,/sentry-sdk\[fastapi\]/,/dsn=os\.environ/],
     ['Spring',/sentry-spring-boot-starter-jakarta/,/sentry\.dsn=\$\{SPOOL_DSN\}/],
     ['Rails',/sentry-rails/,/config\.dsn\s*=\s*ENV/],
     ['Laravel',/composer require sentry\/sentry-laravel/,/sentry:publish.*SPOOL_DSN/,/Integration::handles/],
     ['ASP.NET Core',/dotnet add package Sentry\.AspNetCore/,/UseSentry/,/options\.Dsn\s*=/],
    ];
    for(const [name,...instructions] of sections){
     await article.getByRole('link',{name,exact:true}).click();
     const anchor=decodeURIComponent(new URL(page.url()).hash.slice(1));
     const section=await page.evaluate(id=>{
      const heading=document.getElementById(id);if(!heading||heading.tagName!=='H2')return null;
      const nodes=[];for(let node=heading.nextElementSibling;node&&node.tagName!=='H2';node=node.nextElementSibling)nodes.push(node);
      return {title:heading.textContent,text:nodes.map(node=>node.textContent).join('\n'),code:nodes.flatMap(node=>[...node.querySelectorAll('pre code')].map(code=>code.textContent)).join('\n')};
     },anchor);
     assert.ok(section,`${name}: anchor reaches a framework section`);assert.equal(section.title,name);
     assert.ok(section.code.length>0,`${name}: visible configuration examples`);
     for(const instruction of instructions)assert.match(section.code,instruction,`${name}: install and DSN instructions are published`);
     if(name==='Django and FastAPI')assert.match(section.text,/Python has no source maps/i);
    }
    await article.getByRole('link',{name:'JavaScript source-map step',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#javascript-source-maps');
    const maps=await page.locator('#javascript-source-maps').evaluate(heading=>{let text='';for(let node=heading.nextElementSibling;node&&node.tagName!=='H2';node=node.nextElementSibling)text+=node.textContent+'\n';return text;});
    for(const instruction of [/productionBrowserSourceMaps/,/next build --webpack/,/spool-sourcemaps/,/--key-env SPOOL_DEPLOY_KEY/,/debug ID/])assert.match(maps,instruction);
    await article.getByRole('link',{name:'tunnel replacement',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#replace-tunnelroute');
    const tunnel=await page.locator('#replace-tunnelroute').evaluate(heading=>{let text='';for(let node=heading.nextElementSibling;node&&node.tagName!=='H2';node=node.nextElementSibling)text+=node.textContent+'\n';return text;});
    for(const instruction of [/tunnelRoute/,/hosted ingest/,/cannot send to Spool/,/tunnel: '[/]monitoring'/,/spoolTunnelRoute/,/nodeTunnel/])assert.match(tunnel,instruction);
    // Every link into a published document must resolve anonymously and keep its target anchor.
    const links=await article.locator('a').evaluateAll(links=>links.map(link=>link.getAttribute('href')));
    for(const href of new Set(links.filter(href=>href.startsWith('/docs')))){
     const url=new URL(href,origin),response=await fetch(url);assert.equal(response.status,200,href);
     const linked=await response.text();if(url.hash)assert.ok(linked.includes(`id="${url.hash.slice(1)}"`),href);
    }
    const liveArticle=await article.innerHTML();
    await page.setContent(staticHtml);
    assert.equal(await page.locator('article').innerHTML(),liveArticle,'generated static HTML publishes the complete same guide');
    assert.equal(await page.getByRole('navigation',{name:'Docs',exact:true}).getByRole('link',{name:'Framework setup',exact:true}).getAttribute('aria-current'),'page');
    console.log('PROBE SDK-020 G5: anonymous docs navigation, seven configuration sections, source maps, Python guidance, tunnel replacement and generated static article passed.');
   }finally{await context.close();}
  }finally{await browser.close();}
 }
 for(const path of ['/app','/setup','/projects','/projects/synthetic-project','/projects/synthetic-project/releases/web@1.2.0','/projects/synthetic-project/releases/setup/source-maps']){const response=await fetch(origin+path,{redirect:'manual'});assert.equal(response.status,303);const destination=new URL(response.headers.get('location'),origin);assert.equal(destination.pathname,'/sign-in');assert.equal(destination.searchParams.get('returnTo'),path);}
 for(const path of ['/missing','/health/extra'])assert.equal((await fetch(origin+path,{redirect:'manual'})).status,404);
 for(const path of ['/api','/api/missing','/api/projects','/api/archive'])assert.equal((await fetch(origin+path)).status,401);
 const form=await (await fetch(origin+'/sign-in')).text();
 assert.doesNotMatch(form,/href=["'][^"']*\/auth\/(?:dev\/enter|one-click)/,'an anonymous local browser is offered no owner shortcut');
 const ownerForm=await (await fetch(origin+'/sign-in',{headers:{'x-rer-dev-key':testDevKey}})).text();
 assert.match(ownerForm,/href=["'][^"']*\/auth\/dev\/enter\?as=owner(?:&|["'])/,'the explicit owner gate retains owner sign-in');
 assert.equal((await fetch(origin+'/__dev/outbox')).status,404,'the outbox needs the key gate');
 assert.equal((await fetch(origin+'/__dev/personas',{redirect:'manual'})).status,404,'dev personas stay hidden before document authorization');
 let cookie=await signIn(origin);
 const headers={Cookie:cookie,Origin:origin,'Content-Type':'application/json'};
 for(const path of ['/','/app']){const pending=await fetch(origin+path,{headers,redirect:'manual'});assert.equal(pending.status,303);assert.equal(pending.headers.get('location'),'/setup');}
 for(const path of ['/missing','/projects/missing/unknown'])assert.equal((await fetch(origin+path,{headers,redirect:'manual'})).status,404);
 assert.equal((await fetch(origin+'/setup',{headers,redirect:'manual'})).status,200);
 const create=(value,authority=headers)=>fetch(origin+'/api/projects',{method:'POST',headers:authority,body:JSON.stringify(value)});
 assert.equal((await create({id:'fresh',name:'Fresh'},{Origin:origin,'Content-Type':'application/json'})).status,401);
 assert.equal((await create({id:'fresh',name:'Fresh'},{...headers,Origin:'https://remote.invalid'})).status,403);
 assert.equal((await create({id:'invalid identifier',name:'Fresh'})).status,400);
 assert.equal((await (await fetch(origin+'/api/projects',{headers})).json()).length,0);
 assert.equal((await fetch(origin+'/setup',{headers,redirect:'manual'})).status,200);
 const created=await create({id:'fresh',name:'Fresh'});assert.equal(created.status,201);const project=await created.json();
 await settingsPrerequisiteGuides(origin,cookie,project.id);
 assert.deepEqual(await (await fetch(origin+'/setup/state')).json(),{state:'claimed'});
 await assertLobby(await fetch(origin+'/'),true);
 const agentResponse=await fetch(origin+'/api/projects/fresh/keys',{method:'POST',headers,body:JSON.stringify({kind:'agent'})});assert.equal(agentResponse.status,201);const agent=await agentResponse.json();
 for(const key of [project.ingestKey,agent.key,'test-deploy-grant-not-an-owner']){
  const grant={Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+key};
  assert.ok([401,403].includes((await create({id:'not-owner',name:'Denied'},grant)).status));
  const document=await fetch(origin+'/setup',{headers:grant,redirect:'manual'});assert.equal(document.status,303);const destination=new URL(document.headers.get('location'),origin);assert.equal(destination.pathname,'/sign-in');assert.equal(destination.searchParams.get('returnTo'),'/setup');
 }
 assert.equal((await (await fetch(origin+'/api/projects',{headers})).json()).length,1);
 const complete=await fetch(origin+'/setup',{headers,redirect:'manual'});assert.equal(complete.status,303);assert.equal(complete.headers.get('location'),'/');
 {const owner=await fetch(origin,{headers});assert.equal(owner.status,200);assert.ok((await owner.text()).includes('<script'),'owners keep the workbench at /');}
 assert.equal((await fetch(origin+'/missing',{headers})).status,404);
 assert.equal((await fetch(origin+'/auth/bootstrap',{method:'POST',headers,body:JSON.stringify({token:testSetupToken,displayName:'Second owner'}),redirect:'manual'})).status,409);
 assert.equal((await fetch(origin+'/api/projects',{headers:{Cookie:'errors_session=old-password-session'}})).status,401);
 const session=await (await fetch(origin+'/auth/session',{headers})).json();
 const revoked=await fetch(origin+'/auth/session/revoke',{method:'POST',headers,body:JSON.stringify({sessionId:session.id})});assert.equal(revoked.status,204);
 assert.equal((await create({id:'revoked',name:'Revoked'})).status,401);
 const denied=new URL((await fetch(origin+'/setup',{headers,redirect:'manual'})).headers.get('location'),origin);assert.equal(denied.pathname,'/sign-in');assert.equal(denied.searchParams.get('returnTo'),'/setup');
 assert.equal((await fetch(origin+'/api/projects',{headers})).status,401);await assertLobby(await fetch(origin,{headers,redirect:'manual'}),true);
 console.log('Spool runtime: DB health, server document gate, direct API gate, local owner admission, second-claim refusal and immediate revocation passed.');
}catch(error){failure=error;throw new Error('Owner runtime journey failed; private runtime details withheld');}finally{
 try{restoreFetch();}catch{}
 let beforeStop,afterStop;
 if(failure)try{beforeStop=worker.diagnostic();}catch{}
 try{await worker.stop();}finally{
  if(failure){try{afterStop=worker.diagnostic();}catch{}try{emitRuntimeDiagnostic(failure,beforeStop,afterStop);}catch{}}
 }
}
