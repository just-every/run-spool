import assert from 'node:assert/strict';
import {launchBrowser} from '../browser-launch.mjs';
import {isolated,captured,done,error} from './delegation-fixture.mjs';

await isolated(async(app,github)=>{
 const shop=await captured(app,'browser-shop');
 const proposal=done(await shop.create());
 const browser=await launchBrowser();
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},extraHTTPHeaders:{Cookie:app.cookie}});
  const issue=app.origin+'/projects/'+shop.project+'/issues/'+shop.issue;
  await page.goto(issue);
  await page.getByText('Review standing draft permission',{exact:true}).click();
  const allow=page.getByRole('button',{name:'Allow standing draft permission'});
  assert.ok(await allow.isDisabled());
  await page.getByLabel('Allow recurring draft data PRs until withdrawn').check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await allow.click();
  await page.getByRole('button',{name:'Withdraw draft permission'}).waitFor();
  assert.equal(github.requests.length,0);
  const proof=(await shop.read(proposal.id)).proofReference;
  assert.ok(proof);
  github.state.losePullResponse=true;
  assert.equal(error(await shop.advance(proposal.id,proof)).code,'fix_outcome_uncertain');
  const received=github.requests.length;
  await app.schedule(Date.now());
  await page.goto(app.origin+'/projects/'+shop.project+'/settings#settings-alerts');
  await page.getByRole('button',{name:'Withdraw draft permission'}).click();
  await page.getByText('Permission withdrawn.',{exact:false}).waitFor();
  assert.equal((await shop.list()).delegations.length,0);
  await page.goto(issue);
  await page.getByText('Provider outcome uncertain',{exact:true}).waitFor();
  await page.getByLabel('Evidence code').fill('draft_checked');
  const reconcile=page.getByRole('button',{name:'Reconcile accepted'});
  assert.ok(await reconcile.isDisabled());
  await page.getByLabel('Verified draft number').fill('1');
  await page.getByLabel('Verified draft head SHA',{exact:false}).fill(github.state.refs.get('heads/'+github.state.pulls[0].head));
  await reconcile.click();
  await page.getByText('Draft pull request open',{exact:true}).waitFor();
  assert.equal((await shop.read(proposal.id)).states.pullRequest.number,1);
  assert.equal(github.requests.length,received);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  console.log('Native owner opt-in, settings withdrawal and reconciliation after withdrawal passed at 390px.');
 } finally {await browser.close();}
});
