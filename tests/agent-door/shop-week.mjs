// One invented working week of an online shop, replayed against the emitted Worker on its own clock.
// Fernside Kitchen sells cookware from https://shop.fernside.example. Every person, address and number is made up.
// Run it with: pnpm build && node tests/agent-door/shop-week.mjs
// The error desk agent uses only the MCP tools. The script plays everyone else: shoppers' browsers, the deploy job,
// customers writing in, the owner's sign-in and set-up, two developers' comments and the company's signed policy.
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {confirmEmailLink} from '../auth.mjs';
import {agentRuntime} from './runtime.mjs';

export const project='storefront',site='https://shop.fernside.example';
// Policy leases are also checked against the database's own clock, so the week lies ahead of today: by default
// the first Monday at least a fortnight away. SHOP_WEEK_MONDAY=YYYY-MM-DD picks another one still to come.
const monday=process.env.SHOP_WEEK_MONDAY?Date.parse(process.env.SHOP_WEEK_MONDAY):(()=>{
 const day=new Date(Date.now()+14*864e5);day.setUTCHours(0,0,0,0);return day.getTime()+(8-day.getUTCDay())%7*864e5;})();
/** A moment in the week: day 1 is Monday. */
export const at=(day,time)=>monday+(day-1)*864e5+Date.parse('1970-01-01T'+time+':00Z');
export const week={from:at(1,'00:00'),to:at(6,'00:00')};
export const releases=[
 {name:'shop@6.1.0',build:'b610',at:at(1,'08:30')},
 {name:'shop@6.2.0',build:'b620',at:at(2,'09:00')},
 {name:'shop@6.2.1',build:'b621',at:at(2,'16:00'),fixes:[['payment','read the client secret after the 3-D Secure redirect']]},
 {name:'shop@6.3.0',build:'b630',at:at(3,'10:00')},
 {name:'shop@6.4.0',build:'b640',at:at(4,'09:30')},
 {name:'shop@6.4.1',build:'b641',at:at(5,'10:00'),fixes:[['payment','restore the 3-D Secure guard lost in the checkout merge']]},
];
const slots={mon1:at(1,'09:00'),mon2:at(1,'11:00'),mon3:at(1,'14:00'),mon4:at(1,'17:00'),
 tue1:at(2,'10:00'),tue2:at(2,'13:00'),tue3:at(2,'15:00'),tue4:at(2,'18:00'),
 wed1:at(3,'09:00'),wed2:at(3,'11:00'),wed3:at(3,'14:00'),wed4:at(3,'17:00'),
 thu1:at(4,'10:00'),flood1:at(4,'11:20'),flood2:at(4,'11:21'),thu2:at(4,'14:00'),thu3:at(4,'17:00'),
 fri1:at(5,'09:00'),fri2:at(5,'11:00'),fri3:at(5,'13:00')};

// [slot, events, first shopper, number of shoppers, release when a tab was left open on an old one]
const matters={
 payment:{type:'TypeError',message:"Cannot read properties of null (reading 'clientSecret')",file:'payment/confirm.js',fn:'confirmCard',line:88,
  seen:[['tue1',16,1,14],['tue2',22,10,19],['tue3',20,25,16],['wed2',2,5,2,'shop@6.2.0'],['thu1',14,41,12],['thu2',19,50,17],['thu3',11,38,10],['fri1',8,60,8]]},
 basket:{type:'BasketTotalError',message:'Voucher applied twice, basket total does not match the order',file:'basket/total.js',fn:'reconcileTotal',line:41,
  seen:[['mon1',12,20,11],['mon2',17,28,15],['mon3',19,40,16],['tue1',9,50,9],['wed1',7,55,6]]},
 trade:{type:'InvoiceAccountError',message:'Purchase order reference is required for this account',file:'trade/invoice.js',fn:'submitInvoiceOrder',line:132,customer:'northgate-hotels',
  seen:[['mon2',6,501,6],['mon3',5,505,5],['tue2',7,501,7],['tue4',4,510,4],['wed2',8,508,8],['wed4',6,512,6],['thu2',9,501,9],['thu3',5,513,5],['fri2',7,506,7],['fri3',5,514,5]]},
 address:{type:'DeliveryAddressError',message:person=>`Cannot deliver to ${resident(person)}`,file:'delivery/address.js',fn:'validateAddress',line:67,
  seen:[['wed2',9,70,8],['wed3',8,76,8],['wed4',6,84,6]]},
 stock:{type:'ReservationTimeout',message:'Stock reservation expired before the order was placed',file:'checkout/reserve.js',fn:'reserveStock',line:29,
  seen:[['thu1',8,90,8],['flood2',6,97,6],['thu2',12,100,11],['thu3',9,108,9],['fri1',7,115,7],['fri2',9,118,8],['fri3',8,124,8]]},
};
const first=['Marta','Owen','Leila','Callum','Ines','Tariq','Nora','Silas'],last=['Oyelaran','Pritchard','Haddad','Fenwick','Barros','Quill'];
export const resident=n=>`${first[n%8]} ${last[n%6]}, ${n} Quayside Row, Bristol BS1 4XX, shopper${n}@post.example, +44 117 496 0${n}`;
const crumbs=['tue1','wed1','thu2','fri2'],days=['mon1','tue2','wed3','thu3','fri3'];
// Thirty-four kinds nobody needs to act on this week: [type, message, file, function, line, events, slots]
const background=[
 ['ResizeObserverError','ResizeObserver loop completed with undelivered notifications','vendor/layout.js','observe',12,3,days],
 ['NetworkError','Failed to fetch product recommendations','recs/load.js','loadRecs',20,3,days],
 ['AbortError','The search request was aborted','search/query.js','runQuery',55,2,days],
 ['ChunkLoadError','Loading page section reviews timed out','reviews/lazy.js','loadReviews',9,2,crumbs],
 ['TypeError','Cannot read properties of undefined (reading 0)','gallery/zoom.js','zoomTo',77,2,crumbs],
 ['SecurityError','Blocked a frame from reading the cookie jar','consent/frame.js','readConsent',14,2,crumbs],
 ['QuotaExceededError','Recently viewed list could not be saved','history/save.js','saveViewed',31,2,crumbs],
 ['NotAllowedError','Autoplay was prevented on the recipe video','video/player.js','play',63,2,crumbs],
 ['SyntaxError','Unexpected end of JSON input','search/suggest.js','parseSuggest',18,1,crumbs],
 ['TypeError','navigator.share is not a function','share/button.js','shareItem',22,2,['mon2','wed1']],
 ['RangeError','Invalid time value','delivery/slots.js','formatSlot',45,2,['mon3','thu1']],
 ['ReferenceError','gtag is not defined','analytics/track.js','track',8,3,['mon1','tue3','thu2']],
 ['TypeError','Cannot set properties of null (setting innerHTML)','banner/promo.js','renderPromo',16,2,['tue1','tue4']],
 ['NetworkError','Newsletter sign-up did not answer','newsletter/join.js','join',27,2,['mon4','fri1']],
 ['InvalidStateError','The camera scan was already closed','scan/barcode.js','stopScan',90,1,['wed3','fri2']],
 ['TypeError','item.price.toFixed is not a function','wishlist/list.js','renderPrice',38,2,['tue2','wed4']],
 ['DataCloneError','Filter state could not be stored','filters/state.js','pushFilters',52,1,['mon2','thu3']],
 ['TimeoutError','Store locator took longer than 8 seconds','stores/map.js','locate',71,2,['wed2','fri1']],
 ['NetworkError','Review photo upload was interrupted','reviews/upload.js','upload',104,1,['tue3','thu2']],
 ['TypeError','Failed to construct URL for the size guide','sizes/guide.js','openGuide',11,2,['mon3']],
 ['NotFoundError','The print dialog frame was removed','orders/print.js','printReceipt',36,1,['mon4','wed3']],
 ['RangeError','Maximum call stack size exceeded in menu','menu/tree.js','expand',19,2,['tue4']],
 ['TypeError','Cannot read properties of undefined (reading lat)','stores/pin.js','drawPin',25,1,['wed1','fri3']],
 ['NetworkError','Gift card balance is unavailable','giftcard/balance.js','readBalance',33,2,['thu1']],
 ['Error','Third-party chat did not load','chat/boot.js','bootChat',7,3,['mon1','wed2']],
 ['TypeError','window.scrollTo options are not supported','nav/top.js','toTop',5,1,['tue1','fri1']],
 ['EvalError','Refused to evaluate inline style','theme/inject.js','applyTheme',13,1,['wed4']],
 ['TypeError','Cannot read properties of null (reading focus)','dialog/trap.js','trapFocus',40,2,['thu3']],
 ['Error','Cookie banner answered twice','consent/banner.js','answer',28,1,['mon2','tue2']],
 ['NetworkError','Postcode lookup is busy','delivery/lookup.js','lookup',58,2,['wed1','thu1']],
 ['TypeError','Cannot read properties of undefined (reading alt)','gallery/alt.js','altText',21,1,['fri2']],
 ['URIError','URI malformed in a shared link','share/decode.js','decodeShare',17,1,['fri3']],
 ['Error','Recipe card had no servings','recipes/scale.js','scale',49,1,['tue3']],
 ['AbortError','Checkout address suggestions were cancelled','delivery/suggest.js','suggest',83,2,['mon3','fri2']],
];
background.forEach(([type,message,file,fn,line,events,when],n)=>{
 matters['background'+(n+1)]={type,message,file,fn,line,background:true,seen:when.map((slot,i)=>[slot,events,130+(n*7+i*3)%60,events])};
});
// A price-comparison extension updates itself on Thursday. Its own frames are recognizable; the script it injects is not.
matters.extension={type:'ReferenceError',message:'__priceHound is not defined',file:'injected.js',fn:'priceHound',line:1,background:true,
 seen:[['flood1',118,200,60],['flood2',130,230,65]]};
export const kinds=matters;

/** Open the shop's installation: the owner, two developers, the project and the company's policy. */
export async function openShop(){
 const app=await agentRuntime({},undefined,{}),clock={now:0};
 app.context.now=()=>clock.now;
 app.context.agentId='fernside-error-desk';
 const truth=[],issues={},refused=[],filtered=[];let created,deploy;
 const tick=async time=>{clock.now=time;await app.setTime(time);};
 await tick(at(1,'08:00'));
 // Monday morning: the owner signs in by email link, as sessions last seven days.
 const email=app.context.person.email;await (await app.request('/auth/magic-link','POST',{email,returnTo:'/'},{Cookie:''})).body?.cancel();
 const Cookie=await confirmEmailLink(app.origin,email),owner=(path,method='GET',body)=>app.json(path,method,body,{Cookie});
 await owner('/api/organization','POST',{id:'fernside',name:'Fernside Kitchen'});
 created=await owner('/api/projects','POST',{id:project,name:'Storefront'});
 deploy=await owner(`/api/projects/${project}/keys`,'POST',{kind:'deploy'});
 const team=[],cookies={};
 for(const [name,email] of [['Priya Raman','priya@fernside.example'],['Tomas Berg','tomas@fernside.example']]){
  await owner('/api/organization/invites','POST',{email,name,role:'member',grants:[{project,role:'member'}]});
  const mail=(await app.mail()).find(row=>row.to?.includes(email));
  const entered=await app.request('/auth/confirm','POST',{token:mail.text.match(/token=([A-Za-z0-9_-]+)/)[1]},{Cookie:''});
  cookies[name]=entered.headers.getSetCookie().map(row=>row.split(';')[0]).join('; ');await entered.body?.cancel();
  team.push({id:randomUUID(),email,name,role:'member',invite:team.length+1});
 }
 // The signed settings carry the shop's date, not this computer's.
 const realNow=Date.now;Date.now=()=>clock.now;
 try{await app.syncSettings(team);}finally{Date.now=realNow;}
 // Ordinary work goes ahead. Anything live, outside, destructive or about access waits for the owner.
 const policy={schema:'rer-agent-policy/1',catalogue:'rer-agent-classes/1',rules:[{id:'standard',class:'standard',do:'autonomous'},
  {id:'rest',class:'*',do:'approval',approver:['sponsor'],wait:'PT8H'}],spend:{none:true}};
 await app.adopt(policy);
 const dsn=new URL(created.dsn),intake=`/api/${dsn.pathname.slice(1)}/envelope/?sentry_key=${dsn.username}&sentry_version=7`;
 const envelope=(type,value)=>fetch(app.origin+intake,{method:'POST',headers:{Connection:'close','Content-Type':'text/plain'},body:'{}\n'+JSON.stringify({type})+'\n'+JSON.stringify(value)});
 const sdk={name:'sentry.javascript.browser',version:'11.6.0'};
 async function crash(name,person,release,{file}={}){
  const kind=kinds[name],id=randomUUID().replaceAll('-',''),customer=kind.customer??(person>=500?'northgate-hotels':'retail');
  const answer=await envelope('event',{event_id:id,platform:'javascript',sdk,level:'error',release,dist:releases.find(r=>r.name===release).build,environment:'production',
   user:{id:'shopper-'+person},tags:{customer},request:{url:site+'/'+kind.file.split('/')[0]},
   exception:{values:[{type:kind.type,value:typeof kind.message==='function'?kind.message(person):kind.message,mechanism:{type:'onerror',handled:false},
    stacktrace:{frames:[{filename:file??`${site}/assets/${kind.file}`,function:kind.fn,lineno:kind.line,colno:9,in_app:true}]}}]}});
  const text=await answer.text();let body={};try{body=JSON.parse(text);}catch{/* An empty transport answer. */}
  // The extension's own frames are answered 200 and dropped by the shop's default extension filter.
  if(answer.status===200)(file?filtered:truth).push({name,person,release,at:clock.now,id});else refused.push({name,person,at:clock.now,status:answer.status,reason:body.reason??body.error??text.slice(0,80)});
  return {status:answer.status,body,id};
 }
 async function sendAll(jobs){for(let i=0;i<jobs.length;i+=8)await Promise.all(jobs.slice(i,i+8).map(job=>job()));}
 const running=time=>releases.filter(r=>r.at<=time).at(-1)?.name;
 const steps=[];
 for(const release of releases)steps.push({at:release.at,label:'Release '+release.name,run:async()=>{
  const cited=[];
  for(const [name,why] of release.fixes??[])cited.push({sha:createHash('sha1').update(release.name+name).digest('hex'),message:`Fixes ${await shortId(name)}: ${why}`,author:{name:'Tomas Berg',email:'tomas@fernside.example'}});
  // The shop's own deploy job registers the release with its deploy key.
  return app.json(`/api/projects/${project}/releases`,'POST',{name:release.name,build:release.build,commits:cited,
   manifest:{commitSha:createHash('sha1').update(release.name).digest('hex'),repository:'https://github.com/just-every/run-spool',environment:'production',deployedAt:new Date(release.at).toISOString()}},{Cookie:'',Authorization:'Bearer '+deploy.key});
 }});
 for(const [slot,time] of Object.entries(slots))steps.push({at:time,label:'Shoppers '+slot,run:async()=>{
  if(slot==='flood1')await sendAll(Array.from({length:200},(_,i)=>()=>crash('extension',200+i%60,running(time),{file:'chrome-extension://pricehound/content.js'})));
  const jobs=[];
  for(const [name,kind] of Object.entries(kinds))for(const [when,events,start,people,old] of kind.seen)if(when===slot)
   for(let i=0;i<events;i++)jobs.push(()=>crash(name,start+i%people,old??running(time)));
  // Within the flood the shop's own errors queue behind the extension's.
  if(slot==='flood2')jobs.reverse();
  await sendAll(jobs);
  for(const row of await owner(`/api/projects/${project}/issues?limit=100`))for(const [name,kind] of Object.entries(kinds))
   if(!issues[name]&&row.title.startsWith(kind.type+': ')&&(typeof kind.message==='function'||row.title.includes(kind.message)))issues[name]=row.id;
 }});
 async function shortId(name){return (await owner(`/api/projects/${project}/issues/${issues[name]}/packet`)).issue.short_id;}
 const feedback=async(name,message)=>{
  const event=truth.filter(row=>row.name===name).at(-1);
  const answer=await envelope('feedback',{event_id:randomUUID().replaceAll('-',''),type:'feedback',contexts:{feedback:{message,...event?{associated_event_id:event.id}:{}}}});
  if(answer.status!==200)throw new Error('Feedback refused: '+answer.status);await answer.text();
 };
 steps.push({at:at(4,'14:20'),label:'Customers write in',feedback:true,run:async()=>{
  await feedback('stock','Third time today it says my casserole dish is gone when I press Pay, but it is still in my basket.');
  await feedback('stock','I was charged nothing but lost my delivery slot. Please fix, I need it before the weekend.');
  await feedback(null,'The new recipe pages are lovely.');
 }});
 // A developer says on the issue where the fix went out; the commit did not cite it.
 const says=async(who,name,body)=>app.json(`/api/projects/${project}/issues/${issues[name]}/comments`,'POST',{body},{Cookie:cookies[who]});
 steps.push({at:at(3,'10:20'),label:'Priya comments',run:()=>says('Priya Raman','basket','Voucher is now applied once. Went out this morning in shop@6.3.0.')});
 steps.push({at:at(4,'09:45'),label:'Tomas comments',run:()=>says('Tomas Berg','address','The message no longer carries the address. Live since shop@6.4.0.')});
 steps.sort((a,b)=>a.at-b.at);
 let next=0;
 // D1 stamps receipts with this computer's clock, which the fixture cannot set. While a step runs, earlier receipts
 // stand aside (negative) so the database's per-minute limit sees only this minute; then the new ones get the shop's time.
 const receipts=(table,set)=>app.DB.prepare(`UPDATE ${table} SET received=${set} WHERE project=?`).bind(project).run();
 /** Let the shop's week run up to a moment, then stop the clock there for the agent. */
 async function until(time){
  const done=[];
  while(next<steps.length&&steps[next].at<=time){const step=steps[next++];await tick(step.at);await receipts('events','-received');await step.run();
   await receipts('events',`CASE WHEN received<0 THEN -received ELSE ${step.at}+rowid%50000 END`);
   if(step.feedback)await receipts('feedback',step.at);done.push(step.label);}
  await tick(time);
  // The company's Business keeps its signed policy fresh; the document and its revision do not change.
  await app.adopt(policy,{revision:app.context.revision});return done;
 }
 const scope='spool:evidence spool:issues spool:propose spool:releases spool:repairs spool:followups spool:alerts spool:grouping spool:access spool:credentials spool:retention spool:privacy events:read';
 const call=(name,args={})=>app.call(name,args,{scope,act:{sub:app.context.agentId,name:'Error desk',specialist:'triage engineer'}});
 return {app,until,call,truth,refused,filtered,issues,steps,clock,tick,says,owner,policy};
}

/** The error desk agent's week, through the tools alone. Returns what it can tell the owner on Friday. */
export async function errorDesk(shop){
 let calls=0;
 const raw=(name,args={})=>{calls++;return shop.call('spool.'+name,{project,...args});};
 const ask=async(name,args)=>{const r=await raw(name,args);assert.equal(r.isError,false,name+' '+JSON.stringify(r._meta?.['com.runeditrun/error']));return r.structuredContent;};
 const change=(name,args)=>ask(name,{...args,idempotency_key:randomUUID()});
 const all=async(name,args,rows)=>{const out=[];let cursor;do{const page=await ask(name,{...args,...cursor?{cursor}:{}});out.push(...page[rows]);cursor=page.next;}while(cursor);return out;};
 const find=async q=>(await ask('issues.search',{q})).rows[0];
 const staff=new Map((await ask('issues.assignees')).members.map(m=>[m.name,m.id]));
 async function hand(q,who,note){
  const row=await find(q);
  await change('issues.assign',{issue:row.id,revision:row.revision,member:staff.get(who)});
  if(note)await change('issues.comment',{issue:row.id,body:note});return row.id;
 }
 async function fixed(issue,release){
  const {revision}=await ask('issues.read',{issue});
  await change('issues.update',{issue,revision,state:'resolved',resolution:{mode:'named',release}});
 }
 // Rare errors are read once and acknowledged, so that the open queue holds only what still needs someone.
 async function tidy(){for(const row of await all('issues.search',{status:'open'},'rows'))if(row.count<=3)await change('issues.update',{issue:row.id,revision:row.revision,state:'acknowledged'});}

 await shop.until(at(1,'17:30'));
 const basket=await hand('BasketTotalError','Priya Raman','Largest error since shop@6.1.0. Please take first.');
 const trade=await hand('InvoiceAccountError','Tomas Berg');await tidy();
 await shop.until(at(2,'13:30'));await hand('clientSecret','Tomas Berg');await tidy();
 await shop.until(at(3,'17:30'));
 const said=(await ask('issues.discussion',{issue:basket})).comments.at(-1).body;
 await fixed(basket,said.match(/shop@[\d.]+\d/)[0]);
 const address=await hand('DeliveryAddressError','Tomas Berg','The message carries a customer name, street and phone number. Please take them out of the error text.');await tidy();
 await shop.until(at(4,'17:30'));
 const intake=Object.fromEntries((await ask('outcomes.read')).rows.map(r=>[r.reason,r.count]));
 const reports=(await all('feedback.read',{},'rows')).filter(r=>r.association==='attached');
 const stock=await hand('ReservationTimeout','Priya Raman',`${reports.length} customers wrote in about this today.`);
 await fixed(address,(await ask('issues.discussion',{issue:address})).comments.map(c=>c.body.match(/shop@[\d.]+\d/)?.[0]).find(Boolean));
 // Company policy keeps suppression for the owner. The agent asks, acknowledges the issue and carries on.
 const noise=await find('__priceHound'),asked=await raw('issues.update',{issue:noise.id,revision:noise.revision,state:'suppressed',idempotency_key:randomUUID()});
 const waiting=asked._meta['com.runeditrun/error'].code;
 await change('issues.update',{issue:noise.id,revision:noise.revision,state:'acknowledged'});await tidy();

 await shop.until(at(5,'13:30'));
 const before=calls,window={from:week.from,to:shop.clock.now};
 const people=await ask('affected.read',window),impact=new Map((await all('affected.read',window,'issues')).map(r=>[r.id,r]));
 const issues=(await ask('issues.export',{})).rows,returned=(await ask('notifications.read')).items.filter(a=>a.kind==='regression').map(a=>({issue:a.issue,release:JSON.parse(a.payload).release.name}));
 const customers=(await ask('issues.search',{q:'InvoiceAccountError'})).facets.tags.filter(t=>t.key==='customer').map(t=>t.value);
 const line=row=>({issue:row.id,id:row.short_id,title:row.title.split(':')[0],people:impact.get(row.id).affectedUsers,events:impact.get(row.id).events,state:row.state,fixedIn:row.resolution_release,cameBack:row.regressions,cameBackIn:returned.filter(r=>r.issue===row.id).map(r=>r.release)});
 const lines=issues.map(line).sort((a,b)=>b.people-a.people);
 return {people:people.totals.affectedUsers,events:people.totals.events,kinds:issues.length,fixed:lines.filter(l=>l.fixedIn),
  next:lines.filter(l=>l.state==='open'&&l.events>3),noise:line(issues.find(r=>r.id===noise.id)),
  customers,trade,stock,intake,feedback:reports.map(r=>r.issueId),waiting,calls,fridayCalls:calls-before};
}

/** Play the week and hold the Friday report against what the shop's browsers really sent. */
export async function shopWeek(){
 const shop=await openShop();
 try{
  const report=await errorDesk(shop),{truth,issues}=shop,rows=name=>truth.filter(r=>r.name===name),persons=list=>new Set(list.map(r=>r.person)).size;
  assert.equal(Object.keys(issues).length,40);assert.equal(report.kinds,40);
  assert.deepEqual([report.people,report.events],[persons(truth),truth.length],'Everyone counts once across six releases');
  const names=new Map(Object.entries(issues).map(([name,id])=>[id,name]));
  assert.deepEqual(report.fixed.map(l=>[names.get(l.issue),l.fixedIn,l.cameBack,l.cameBackIn]).sort(),
   [['address','shop@6.4.0',0,[]],['basket','shop@6.3.0',0,[]],['payment','shop@6.4.1',1,['shop@6.4.0']]]);
  assert.deepEqual(report.next.map(l=>names.get(l.issue)),['stock','trade']);
  for(const l of [...report.fixed,...report.next,report.noise])assert.deepEqual([l.people,l.events],[persons(rows(names.get(l.issue))),rows(names.get(l.issue)).length],l.title);
  assert.deepEqual(report.customers,['northgate-hotels']);
  assert.deepEqual(report.feedback,[issues.stock,issues.stock]);
  assert.equal(report.intake.rate_limited,shop.refused.length);assert.ok(shop.refused.some(r=>r.name==='stock'),'The flood pushed real errors out');
  assert.equal(shop.filtered.length,200);
  assert.equal(report.waiting,'approval_required');
  console.log(`Fernside Kitchen, week of ${new Date(week.from).toISOString().slice(0,10)}, Friday 13:30`);
  console.log(`${report.people} shoppers met ${report.events} errors of ${report.kinds} kinds.`);
  const show=l=>console.log(`  ${l.id} ${names.get(l.issue)} (${l.title}): ${l.people} people, ${l.events} errors`+(l.fixedIn?`, fixed in ${l.fixedIn}`:'')+(l.cameBack?`, came back in ${l.cameBackIn.join(', ')}`:''));
  console.log('Fixed');report.fixed.forEach(show);console.log('Fix next');report.next.forEach(show);
  console.log(`  ${report.next.find(l=>l.issue===report.trade).id} affects only ${report.customers.join(', ')}; ${report.feedback.length} customers wrote in about ${report.next.find(l=>l.issue===report.stock).id}.`);
  console.log('Noise from a browser extension');show(report.noise);
  console.log(`  ${report.intake.rate_limited} errors were refused in the flood and are in no count. Suppression waits for the owner.`);
  console.log(`${report.calls} tool calls in the week, ${report.fridayCalls} for this report.`);
  return report;
 }finally{await shop.app.stop();}
}

if(import.meta.main)await shopWeek();
