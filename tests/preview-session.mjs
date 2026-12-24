import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {localCookieName} from '../src/modules/operator-auth/http.mjs';

// Mint an ordinary owner session through the real local CLI endpoint before Dev
// stops. Preview serves the production entry, which never admits dev sessions.
export async function previewOwnerSession(origin,secret) {
 const response=await fetch(origin+'/auth/local/cli-session',{method:'POST',redirect:'manual',headers:{Origin:origin,'content-type':'application/json','x-rer-local-cli':createHmac('sha256',secret).update('local-cli\0sign-in').digest('hex')},body:JSON.stringify({returnTo:'/'})});
 assert.equal(response.status,303);
 const cookies=response.headers.getSetCookie().map(value=>value.split(';')[0]);
 assert.equal(cookies.length,1);await response.body?.cancel();return cookies[0].slice(cookies[0].indexOf('=')+1);
}
export async function browserPreviewSession(page,origin,output,token) {
 const ready=output.split('\n').flatMap(line=>{try{const e=JSON.parse(line);return e.event==='ready'?[e]:[]}catch{return []}});
 assert.equal(ready.length,1);assert.equal(ready[0].url,origin);
 // Preview prints one native owner link on loopback (rer 0.2.95+): never a dev
 // identity. Its fragment holds only a run-owned single-use key; the app names
 // the destination when the key is redeemed. Compare it without printing it.
 assert.equal(ready[0].signedInAs??null,null);
 const link=new URL(ready[0].ownerOpenUrl);
 assert.ok(ready[0].openUrl===ready[0].ownerOpenUrl,'Preview opens its native owner link');
 assert.equal(link.origin,origin);assert.equal(link.pathname,'/__dev/key');
 const fragment=new URLSearchParams(link.hash.slice(1));
 assert.ok(fragment.get('rer-dev'));assert.deepEqual([...fragment.keys()],['rer-dev'],'the link carries a key and no identity');
 const context=page.context();
 assert.equal((await context.request.get(origin+'/api/projects')).status(),401);
 assert.equal((await context.request.get(origin+'/auth/dev/enter')).status(),404);
 await openOwnerLink(page,origin,link.href);
 // The link signed in only the browser that opened it.
 assert.equal((await context.request.get(origin+'/api/projects')).status(),401);
 // Preview overrides the port of this same installation. Its cookie name is
 // port-scoped, so install the genuine native token under Preview's name.
 await context.addCookies([{name:localCookieName('operator_session_local',origin),value:token,url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.goto(origin+'/');await page.waitForURL(origin+'/projects');
 assert.equal((await context.request.get(origin+'/api/projects')).status(),200);
 assert.equal((await context.request.get(origin+'/__dev/outbox')).status(),404);
}

// Open the printed link as its owner does, in a browser of its own. The entry
// page needs JavaScript to read the fragment; the page passed in may have none.
async function openOwnerLink(page,origin,link) {
 const viewport=page.viewportSize(),browser=page.context().browser();
 const owner=await browser.newContext({viewport}),late=await browser.newContext({viewport});
 try {
  const opened=await owner.newPage();await opened.goto(link);await opened.waitForURL(origin+'/projects/journey/issues');
  await opened.getByRole('heading',{name:'Issues',exact:true,level:1}).waitFor();
  assert.equal(await opened.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  const projects=await owner.request.get(origin+'/api/projects');assert.equal(projects.status(),200);
  assert.equal((await projects.json()).length,1,'the owner reaches the project made before Preview');
  assert.equal((await owner.request.get(origin+'/auth/dev/enter')).status(),404);
  // The same link opens nothing a second time.
  const reused=await late.newPage();await reused.goto(link);await reused.getByRole('alert').waitFor();
  assert.equal(new URL(reused.url()).pathname,'/__dev/key');assert.equal(new URL(reused.url()).hash,'');
  assert.equal((await late.request.get(origin+'/api/projects')).status(),401);
 } finally {await owner.close();await late.close();}
}
