import {mkdir} from 'node:fs/promises';
import {importSource} from './source-import.mjs';
import {launchBrowser} from './browser-launch.mjs';
import AxeBuilder from '@axe-core/playwright';
import {followErasure} from './project-erasure/follow.mjs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {startTestWorker} from './worker.mjs';
import {signIn} from './auth.mjs';

async function reportWorkbench(origin,project,from,to,expected){
 const browser=await launchBrowser();
 try {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),cookie=await signIn(origin,{bootstrap:false});
  await context.addCookies(cookie.split('; ').map(pair=>({name:pair.slice(0,pair.indexOf('=')),value:pair.slice(pair.indexOf('=')+1),url:origin})));
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/projects/'+project+'/settings#settings-projects');const configuration=page.getByRole('region',{name:'Reports, dashboards and query tables',exact:true});
  await configuration.getByLabel('View name',{exact:true}).fill('Retained impact comparison');
  const widgets=configuration.locator('.reports-widget'),date=value=>new Date(value).toISOString().slice(0,16);
  for(let n=0;n<2;n++){await widgets.nth(n).getByLabel('Window start (UTC)',{exact:true}).fill(date(from));await widgets.nth(n).getByLabel('Window end (UTC)',{exact:true}).fill(date(to))}
  // Refused windows identify each widget's field and preserve the unsaved draft.
  const future=Date.now()+3600000;
  for(let n=0;n<2;n++){await widgets.nth(n).getByLabel('Window start (UTC)',{exact:true}).fill(date(future-7200000));await widgets.nth(n).getByLabel('Window end (UTC)',{exact:true}).fill(date(future))}
  await configuration.getByRole('button',{name:'Save dashboard',exact:true}).click();
  for(let n=0;n<2;n++){
   const end=widgets.nth(n).getByLabel('Window end (UTC)',{exact:true});
   await end.locator('..').getByRole('alert').waitFor();
   assert.match(await end.locator('..').getByRole('alert').innerText(),/end.*future/i);
   assert.doesNotMatch(await end.locator('..').getByRole('alert').innerText(),/90|[0-9a-f]{8}-[0-9a-f-]{27,}/i);
   assert.equal(await end.getAttribute('aria-invalid'),'true');
   assert.equal(await end.getAttribute('aria-describedby'),await end.locator('..').getByRole('alert').getAttribute('id'));
  }
  const unchanged=await(await fetch(origin+'/api/reporting/items',{headers:{Cookie:cookie}})).json();
  assert.equal(unchanged.items.some(item=>item.name==='Retained impact comparison'),false,'Refused windows create no saved dashboard');
  await widgets.nth(0).getByLabel('Window start (UTC)',{exact:true}).fill(date(from));
  await widgets.nth(0).getByLabel('Window end (UTC)',{exact:true}).fill(date(to));
  assert.equal(await widgets.nth(0).getByRole('alert').count(),0,'Correcting one widget clears only its own error');
  assert.equal(await widgets.nth(1).getByRole('alert').count(),1);
  await widgets.nth(1).getByLabel('Window start (UTC)',{exact:true}).fill(date(from));
  await widgets.nth(1).getByLabel('Window end (UTC)',{exact:true}).fill(date(to));
  const created=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/items'&&response.request().method()==='POST'&&response.status()===201);await configuration.getByRole('button',{name:'Save dashboard',exact:true}).click();const item=await(await created).json();
  await configuration.locator('summary').filter({hasText:'Share this view'}).click();await configuration.getByRole('combobox',{name:'Share audience',exact:true}).selectOption('role');await configuration.getByRole('combobox',{name:'Role',exact:true}).selectOption('read-only');await configuration.getByRole('button',{name:'Add audience',exact:true}).click();
  const sharing=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/'+item.id+'/shares')&&response.status()===200);await configuration.getByRole('button',{name:'Save sharing',exact:true}).click();await sharing;
  const opened=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/items/'+item.id&&response.request().method()==='GET'&&response.status()===200);
  await configuration.getByRole('link',{name:'Open this saved view',exact:true}).click();const dashboard=page.getByRole('region',{name:'Saved reports and dashboards',exact:true});await dashboard.locator('article.reports-widget').nth(1).waitFor();assert.equal(await dashboard.locator('article.reports-widget').count(),2);assert.equal(await dashboard.locator('article.reports-widget').first().locator('dd').innerText(),String(expected.total));
  assert.doesNotMatch(await dashboard.innerText(),/SDK[- ]?0[0-9]{2}|\bnull\b|CREATE TABLE|\{\s*"/i,'saved report explanations use everyday terms');
  const count=(await(await opened).json()).widgets[0];assert.equal(count.project,project);assert.deepEqual({q:count.config.q,from:count.config.from,to:count.config.to},{q:'',from,to});assert.equal(count.data.value,expected.total,'The saved count widget reconciles with the same project report');
  const table=page.getByRole('region',{name:'Query table',exact:true});await table.getByLabel('Window start (UTC)',{exact:true}).fill(date(from));await table.getByLabel('Window end (UTC)',{exact:true}).fill(date(to));
  const assertEvents=data=>{assert.equal(data.total,expected.total);assert.deepEqual(data.rows.map(row=>row.id).sort(),expected.ids,'The table contains exactly the known events, including the release-less event');assert.equal(data.rows.find(row=>row.id===expected.noRelease).release,'');assert.equal(data.bounds.complete,true)};
  const run=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/table-preview'&&response.request().method()==='POST'&&response.status()===200);await table.getByRole('button',{name:'Run query',exact:true}).click();const runData=await(await run).json();assertEvents(runData);await table.locator('tbody tr').nth(3).waitFor();assert.equal(await table.locator('tbody tr').count(),4);
  // Follow one exact event from Reports into Issues, then compare its receipt.
  const eventRow=table.locator(`tbody tr[data-event-id="${expected.noRelease}"]`),eventLink=eventRow.locator('th a');
  assert.doesNotMatch(await table.locator('tbody').innerText(),/\b[0-9a-f]{32}\b|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\{\s*"/i);
  const target=await(await fetch(origin+'/api/projects/'+project+'/issues/'+runData.rows.find(row=>row.id===expected.noRelease).issue+'/packet',{headers:{Cookie:cookie}})).json();
  assert.ok((await eventRow.innerText()).includes(target.issue.short_id));assert.ok((await eventRow.innerText()).includes(target.issue.title),'The event reference names its actual issue');
  assert.ok((await eventRow.innerText()).includes(target.events.find(row=>row.id===expected.noRelease).event.message),'The event reference describes the retained occurrence');
  const reportDate=await eventLink.innerText(),eventHref=await eventLink.getAttribute('href');
  assert.match(reportDate,/^[A-Za-z]{3} \d{1,2}, \d{4}, \d{2}:\d{2} UTC$/,'Reports names the month and time zone without a numeric date order');
  assert.equal(Date.parse(reportDate),Math.floor(expected.noReleaseReceived/60000)*60000,'The displayed date names the captured event’s actual UTC day and minute');
  const reportHref=page.url();await eventLink.click();
  const selected=page.locator(`.metadata[data-event-id="${expected.noRelease}"]`);await selected.waitFor();
  assert.equal((await selected.innerText()).split(' · ')[0],reportDate,'Issues and Reports name the same event’s receipt identically');
  assert.equal(new URL(page.url()).searchParams.get('occurrence'),new URL(eventHref,origin).searchParams.get('occurrence'));
  await page.goto(reportHref);await table.getByLabel('Window start (UTC)',{exact:true}).fill(date(from));await table.getByLabel('Window end (UTC)',{exact:true}).fill(date(to));
  // Returning to Reports also starts its default-window request; await the submitted historical window.
  const rerun=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/table-preview'&&response.request().method()==='POST'&&response.request().postDataJSON()?.from===from&&response.request().postDataJSON()?.to===to&&response.status()===200);await table.getByRole('button',{name:'Run query',exact:true}).click();assertEvents(await(await rerun).json());await table.locator('tbody tr').nth(3).waitFor();
  const saved=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/review/views')&&response.request().method()==='POST'&&response.status()===201);await table.getByRole('button',{name:/^Save query/}).click();const view=await(await saved).json();
  const dashboardDownload=page.waitForEvent('download');await dashboard.getByRole('link',{name:'Export view JSON',exact:true}).click();assert.equal(await(await dashboardDownload).failure(),null);
  // Reopen from persisted definitions, after an unrelated draft proves that the
  // selected saved query, rather than the current inputs, supplies the results.
  await page.reload();await table.getByLabel('Window start (UTC)',{exact:true}).fill(date(from));await table.getByLabel('Window end (UTC)',{exact:true}).fill(date(to));
  await table.getByRole('searchbox',{name:'Event query',exact:true}).fill('environment:synthetic-empty');
  const empty=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/table-preview'&&response.request().postDataJSON()?.query.q==='environment:synthetic-empty'&&response.status()===200);await table.getByRole('button',{name:'Run query',exact:true}).click();assert.equal((await(await empty).json()).total,0);
  const reopened=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/table-preview'&&response.request().postDataJSON()?.query.q===''&&response.status()===200);await table.getByRole('combobox',{name:'Saved query',exact:true}).selectOption(view.id);const restored=await(await reopened).json();assert.deepEqual(restored.query,view.query);assertEvents(restored);await table.locator('tbody tr').nth(3).waitFor();assert.deepEqual((await table.locator('tbody tr').evaluateAll(rows=>rows.map(row=>row.dataset.eventId))).sort(),expected.ids);
  await page.goto(origin+'/projects/'+project+'/settings#settings-projects');await configuration.getByRole('combobox',{name:'View type',exact:true}).selectOption('table');await configuration.getByLabel('View name',{exact:true}).fill('Retained event reconciliation');
  const tableWidget=configuration.locator('.reports-widget');await tableWidget.getByRole('combobox',{name:'Saved query',exact:true}).selectOption(view.id);await tableWidget.getByLabel('Window start (UTC)',{exact:true}).fill(date(from));await tableWidget.getByLabel('Window end (UTC)',{exact:true}).fill(date(to));
  const savedTable=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/items'&&response.request().method()==='POST'&&response.status()===201);await configuration.getByRole('button',{name:'Save query table',exact:true}).click();const tableItem=await(await savedTable).json();
  const openedTable=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/reporting/items/'+tableItem.id&&response.request().method()==='GET'&&response.status()===200);await configuration.getByRole('link',{name:'Open this saved view',exact:true}).click();const persisted=(await(await openedTable).json()).widgets[0];assert.equal(persisted.project,project);assert.equal(persisted.viewId,view.id);assert.deepEqual(persisted.config,{from,to});assert.deepEqual(persisted.data.query,view.query);assertEvents(persisted.data);assert.equal(persisted.data.total,count.data.value,'The reopened saved query table, count widget and report have identical totals');await dashboard.locator('tbody tr').nth(3).waitFor();assert.deepEqual((await dashboard.locator('tbody tr').evaluateAll(rows=>rows.map(row=>row.dataset.eventId))).sort(),expected.ids);
  const download=page.waitForEvent('download');await dashboard.getByRole('link',{name:'Export view JSON',exact:true}).click();assert.equal(await(await download).failure(),null);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual((await new AxeBuilder({page}).include('main').analyze()).violations.filter(row=>['serious','critical'].includes(row.impact)),[]);assert.deepEqual(errors,[]);
  await mkdir('.artifacts/readable-reports',{recursive:true});for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await dashboard.screenshot({path:`.artifacts/readable-reports/table-${width}.png`});}
  await context.close();
 }finally{await browser.close()}
}

// The repeated 01:30 in London represents two different cycles. Exercise the
// same report projection without a clock override, database or browser.
export async function reportCycles(){
 const {reportHistory}=await importSource(new URL('../src/domain/reports/history.ts',import.meta.url));
 const {reportWindow,reportBuckets}=await importSource(new URL('../src/domain/reports/window.ts',import.meta.url));
 const from=Date.parse('2026-10-24T23:00Z'),to=Date.parse('2026-10-26T00:00Z'),minute=60000;
 const at=offset=>from+offset*minute;
 const facts={issues:[],history:[],alerts:[],reviews:[],events:[],corrections:[],outcomes:[]};
 function issue(project,id,start,state,changes){
  facts.issues.push({project,id,state,first_seen:at(start)});
  for(const [offset,action] of changes){
   const created=at(offset);
   if(action==='regression')facts.alerts.push({project,issue:id,kind:action,created});
   else {
    const kind=action==='capture_history_started'||action==='commit_resolution'?action:'triage';
    facts.history.push({project,created,kind,detail:JSON.stringify({issue:id,state:kind==='triage'?action:undefined})});
   }
  }
 }
 issue('north','A',0,'resolved',[
  [0,'capture_history_started'],[5,'acknowledged'],[20,'resolved'],[25,'resolved'],
  [90,'regression'],[110,'commit_resolution'],[150,'regression'],[1500,'resolved'],
 ]);
 issue('south','A',30,'resolved',[[30,'capture_history_started'],[100,'acknowledged'],[160,'resolved']]);
 issue('north','carry',-60,'resolved',[[-60,'capture_history_started'],[60,'acknowledged'],[61,'resolved']]);
 issue('north','review',120,'open',[[120,'capture_history_started']]);
 facts.reviews.push({project:'north',issue:'review',reviewed:at(140)});
 issue('north','legacy',50,'open',[]);

 function read(timeZone){
  const window=reportWindow({from,to,timeZone}),days=reportBuckets(window);
  const {backlog:b,durations:d}=reportHistory(facts,window,days);
  const states=row=>[row.open,row.acknowledged,row.resolved,row.suppressed,row.total,row.excluded];
  assert.deepEqual(states(b.start),[1,0,0,0,1,0]);
  assert.deepEqual(states(b.end),[2,0,2,0,4,1]);
  assert.deepEqual([b.newIssues,b.regressedIssues,b.regressions,b.acknowledgedIssues,b.acknowledgements,b.resolvedIssues,b.resolutions],[3,1,2,3,3,3,4]);
  assert.deepEqual([d.cycleIssueCount,d.cycleCount],[3,5]);
  const coverage=m=>[m.count,m.includedIssueCount,m.incompleteCycleCount,m.incompleteIssueCount,m.medianMs/minute,m.p90Ms/minute];
  // Timed acknowledgements took 5 and 70 min. Recorded resolutions took
  // 20, 20 and 130 min. The carry-in actions contribute to daily counts only.
  assert.deepEqual(coverage(d.acknowledge),[2,2,3,2,37.5,70]);
  assert.deepEqual(coverage(d.repair),[3,2,2,2,20,130]);
  const exclusions=m=>m.excludedIssues.map(r=>[r.project,r.issue,r.cycle?.started]);
  assert.deepEqual(exclusions(d.acknowledge),[['north','A',at(90)],['north','A',at(150)],['north','review',at(120)],['north','legacy',undefined]]);
  assert.deepEqual(exclusions(d.repair),[['north','A',at(150)],['north','review',at(120)],['north','legacy',undefined]]);
  return days.map(r=>[(r.to-r.from)/minute,r.newIssues,r.regressions,r.regressedIssues,
   r.acknowledgements,r.acknowledgedIssues,r.acknowledgeSamples,r.resolutions,r.resolvedIssues,r.repairSamples]);
 }
 assert.deepEqual(read('Europe/London'),[[1500,3,2,1,3,3,2,4,3,3]]);
 assert.deepEqual(read('UTC'),[[60,2,0,0,1,1,1,1,1,1],[1440,1,2,1,2,2,1,3,3,2]]);

 // The old field/value paths and the extra columns must recover every fact
 // in the nested report. The fixture contains no embedded record separators.
 const {reportExport}=await importSource(new URL('../src/domain/reports/export.ts',import.meta.url));
 function project(input,records){
  const window=reportWindow(input),buckets=reportBuckets(window);
  return {window,buckets,...reportHistory(records,window,buckets)};
 }
 async function roundTrip(report){
  const json=reportExport(report,'json'),csv=reportExport(report,'csv');
  assert.equal(json.status,200);assert.equal(csv.status,200);
  const {bounds,...body}=await json.json();
  assert.deepEqual(body,report);assert.equal(bounds.complete,true);
  const [header,...rows]=(await csv.text()).split('\r\n'),columns=header.split(',');
  assert.equal(bounds.rows,rows.length);
  const cells=new Map();
  for(const row of rows){
   const [field,value,...extra]=Array.from(row.matchAll(/"((?:[^"]|"")*)"/g),m=>m[1].replaceAll('""','"'));
   cells.set(field,value);
   const parent=field.slice(0,field.lastIndexOf('.')+1);
   extra.forEach((v,i)=>{if(v!=='')cells.set(parent+columns[i+2],v)});
  }
  function reconcile(value,path=''){
   if(value!==null&&typeof value==='object'){
    for(const [key,child] of Object.entries(value))reconcile(child,path?path+'.'+key:key);
   }else{
    assert.equal(cells.get(path),String(value??''),path);
    cells.delete(path);
   }
  }
  reconcile({...body,bounds});assert.equal(cells.size,0);
  return rows.length;
 }
 await roundTrip(project({from,to,timeZone:'Europe/London'},facts));

 // This boundary is specific to a 30-day history slice. Full reports also
 // spend rows on volume, ownership, release health, scope and coverage.
 const month={from:Date.parse('2026-10-01T00:00Z'),to:Date.parse('2026-10-31T00:00Z'),timeZone:'UTC'};
 const open={issues:[],history:[],alerts:[],reviews:[],events:[],corrections:[],outcomes:[]};
 function pending(n){
  while(open.issues.length<n){
   const id='pending-'+open.issues.length,created=at(open.issues.length);
   open.issues.push({project:'north',id,state:'open',first_seen:created});
   open.history.push({project:'north',kind:'capture_history_started',created,detail:JSON.stringify({issue:id})});
  }
  const report=project(month,open);
  assert.equal(report.backlog.end.open,n);
  for(const m of [report.durations.acknowledge,report.durations.repair]){
   assert.equal(m.count,0);assert.equal(m.incompleteCycleCount,n);
   assert.deepEqual(m.excludedIssues.map(r=>[r.issue,r.cycle.started]),open.issues.map(r=>[r.id,r.first_seen]));
  }
  return report;
 }
 await roundTrip(pending(1000));
 const last=await roundTrip(pending(1625)),over=pending(1626);
 for(const format of ['json','csv']){
  const response=reportExport(over,format);
  assert.equal(response.status,413);assert.equal(response.headers.has('content-disposition'),false);
  const refusal=await response.json();
  assert.deepEqual(refusal.window,over.window);assert.ok(refusal.action);
  // One more pending issue contributes its project, issue and reason twice.
  assert.equal(refusal.matched,last+6);assert.ok(refusal.matched>refusal.limit);
 }
}

// Fixture timestamps are relocated only after real public writes have produced
// events and their actual history. No app clock, transport or database is mocked.
export async function reportsFlow(context){
 await reportCycles();
 let worker;
 try{
  if(!context){
   worker=await startTestWorker(15558);const cookie=await signIn(worker.origin);
   const req=(path,method='GET',body,headers={})=>fetch(worker.origin+path,{method,headers:{Origin:worker.origin,Cookie:cookie,...body?{'Content-Type':'application/json'}:{},...headers},...body?{body:typeof body==='string'?body:JSON.stringify(body)}:{}});
   const json=async(...args)=>{const response=await req(...args);assert.ok(response.ok,`Reports fixture HTTP ${response.status}`);return response.json()};
   context={req,json,origin:worker.origin,db:await worker.db()};
  }
  const {req,json}=context,db=typeof context.db==='function'?await context.db():context.db;
  assert.ok(db,'Reports journey needs its actual Worker D1 for timestamp fixtures');
  const p=await json('/api/projects','POST',{id:'synthetic-find002',name:'Synthetic reports'}),other=await json('/api/projects','POST',{id:'synthetic-find002-other',name:'Synthetic other reports'}),root='/api/projects/'+p.id;
  const me=await json('/api/organization/me');if(!me.organization)await json('/api/organization','POST',{id:'synthetic-find002-org',name:'Synthetic report organization'});
  await json('/api/organization/projects/'+p.id,'PUT',{team:'Synthetic reporting team'});
  await json('/api/organization/projects/'+other.id,'PUT',{team:'Synthetic other team'});
  const policy={id:'hash',email:'drop',username:'drop',ip_address:'drop'};
  for(const project of [p,other]){const base='/api/projects/'+project.id,current=await json(base+'/identity-policy'),preview=await json(base+'/identity-policy/preview','POST',{policy});await json(base+'/identity-policy','PUT',{revision:current.revision,policy,token:preview.token})}
  let serial=0;const sent=[];
  const send=async(project,type,value)=>{const d=new URL(project.dsn),response=await req(`/api${d.pathname}/envelope/?sentry_key=${d.username}&sentry_version=7`,'POST','{}\n'+JSON.stringify({type})+'\n'+JSON.stringify(value),{Cookie:''});assert.equal(response.status,200,'Synthetic Sentry envelope admitted');await response.body?.cancel()};
  const capture=async(project,type,release,user='synthetic-report-user')=>{const event_id=(++serial).toString(16).padStart(32,'0');await send(project,'event',{event_id,...release?{release}:{},platform:'python',environment:'test',...user?{user:{id:user}}:{},exception:{values:[{type,value:'Synthetic report evidence',stacktrace:{frames:[{filename:'/app/report.py',function:type,lineno:8,in_app:true}]}}]}});sent.push({project:project.id,event_id,type});return event_id};
  const issue=async(project,type)=>(await json('/api/projects/'+project.id+'/issues')).find(row=>row.title.startsWith(type+':'));
  const triage=async(type,state)=>{const current=await issue(p,type);await json(root+'/issues/'+current.id,'PATCH',{revision:current.revision,state,resolution:'plain'})};
  await capture(p,'ReportRecur','r1');await triage('ReportRecur','acknowledged');await triage('ReportRecur','resolved');
  await capture(p,'ReportRecur','r2');await triage('ReportRecur','acknowledged');await triage('ReportRecur','resolved');
  await capture(p,'ReportNoRelease',undefined,null);await capture(p,'ReportLegacy','r1');await capture(other,'ReportOther','r1');
  const a=await issue(p,'ReportRecur'),b=await issue(p,'ReportNoRelease'),legacy=await issue(p,'ReportLegacy'),foreign=await issue(other,'ReportOther');
  await json(root+'/issues/'+a.id+'/assignment','PATCH',{revision:a.revision,label:'Synthetic issue owner'});
  const selection={action:'reviewed',issues:[{id:b.id,revision:b.revision}],apply:false},review=await json(root+'/bulk-triage','POST',selection);await json(root+'/bulk-triage','POST',{...selection,apply:true,preview:review.preview});
  const session=(status)=>({sid:crypto.randomUUID().replaceAll('-',''),started:new Date().toISOString(),timestamp:new Date().toISOString(),status,errors:Number(status==='crashed'),did:'synthetic-report-user',attrs:{release:'r2',environment:'test'}});
  await send(p,'session',session('exited'));await send(p,'session',session('crashed'));await send(p,'session',{...session('exited'),attrs:{}});
  await send(p,'client_report',{timestamp:Date.now()/1000,discarded_events:[{reason:'sample_rate',category:'error',quantity:7}]});
  const from=Date.parse('2026-03-07T05:00:00Z'),to=Date.parse('2026-03-10T04:00:00Z'),hour=3600000,first=from+hour,regression=from+25*hour;
  const q=(sql,...args)=>db.prepare(sql).bind(...args),jobs=[];
  for(const [project,id,at] of [[p.id,a.id,first],[p.id,b.id,from+2*hour],[p.id,legacy.id,from+3*hour],[other.id,foreign.id,from+4*hour]])jobs.push(
   q('UPDATE issues SET first_seen=?,last_seen=? WHERE project=? AND id=?',at,at,project,id),
   q("UPDATE audit SET created=? WHERE project=? AND kind='capture_history_started' AND json_extract(detail,'$.issue')=?",at,project,id),
   q("UPDATE alerts SET created=? WHERE project=? AND issue=? AND kind='new_issue'",at,project,id));
  jobs.push(q("DELETE FROM audit WHERE project=? AND kind='capture_history_started' AND json_extract(detail,'$.issue')=?",p.id,legacy.id));
  const eventTimes=[first,regression,from+2*hour,from+3*hour,from+4*hour];
  sent.forEach((e,n)=>jobs.push(q('UPDATE events SET received=? WHERE project=? AND id=?',eventTimes[n],e.project,e.event_id)));
  jobs.push(q("UPDATE alerts SET created=? WHERE project=? AND issue=? AND kind='regression'",regression,p.id,a.id),q('UPDATE issues SET last_seen=? WHERE id=?',regression,a.id));
  const changes=(await q("SELECT id FROM audit WHERE project=? AND kind='triage' AND json_extract(detail,'$.issue')=? ORDER BY created,rowid",p.id,a.id).all()).results;
  assert.equal(changes.length,4);[first+hour,first+5*hour,regression+2*hour,regression+6*hour].forEach((at,n)=>jobs.push(q('UPDATE audit SET created=? WHERE id=?',at,changes[n].id)));
  // Public writes count outcomes per real minute, so one project's reason spans two windows whenever
  // these writes cross a minute boundary. Relocate by merging each reason's counts into the one window.
  jobs.push(q('UPDATE review_stamps SET reviewed=? WHERE project=?',from+3*hour,p.id),q('UPDATE health_sessions SET started=? WHERE project=?',regression,p.id),
   q('INSERT INTO outcomes SELECT project,?,reason,SUM(count) FROM outcomes WHERE project IN (?,?) GROUP BY project,reason',from,p.id,other.id),q('DELETE FROM outcomes WHERE project IN (?,?) AND window<>?',p.id,other.id,from));
  await db.batch(jobs);
  const url=(zone='America/New_York',projects=p.id)=>'/api/reports?'+new URLSearchParams({projects,from:String(from),to:String(to),timeZone:zone});
  let report=await json(url()),utc=await json(url('UTC'));
  assert.equal(report.volume.events,4);assert.equal(report.volume.issues,3);assert.equal(report.volume.affectedUsers,1);assert.equal(report.volume.unattributedEvents,1);assert.equal(report.volume.noReleaseEvents,1);assert.equal(report.volume.sessions,2);
  assert.deepEqual(report.volume,utc.volume,'Changing time zone preserves the instant window and all totals');
  assert.deepEqual(report.buckets.map(row=>(row.to-row.from)/hour),[24,23,24],'Daily boundaries observe spring daylight saving');assert.equal(report.buckets.reduce((n,r)=>n+r.events,0),4);assert.equal(utc.buckets.reduce((n,r)=>n+r.events,0),4);
  assert.equal(report.backlog.newIssues,2);assert.equal(report.backlog.regressions,1);assert.equal(report.backlog.resolutions,2);assert.equal(report.backlog.end.resolved,1);assert.equal(report.backlog.end.open,1);assert.equal(report.backlog.end.excluded,1);assert.equal(report.backlog.excludedIssues[0].issue,legacy.id);
  assert.equal(report.durations.acknowledge.count,2);assert.equal(report.durations.acknowledge.medianMs,1.5*hour);assert.equal(report.durations.acknowledge.p90Ms,2*hour);assert.equal(report.durations.repair.medianMs,5.5*hour);assert.equal(report.durations.repair.p90Ms,6*hour);assert.ok(report.durations.acknowledge.excludedIssues.some(row=>row.issue===b.id));assert.equal(report.review.reviewed,1);
  assert.equal(report.ownership.owned,1);assert.equal(report.ownership.unowned,2);assert.equal(report.ownership.teams[0].issues,3);
  assert.equal(report.releaseStability.errorRows.reduce((n,r)=>n+r.events,0),3);assert.ok(report.releaseStability.errorRows.every(r=>r.release));assert.equal(report.releaseStability.noReleaseEvents,1);
  assert.equal(report.releaseStability.rows[0].sessions,2);assert.equal(report.releaseStability.rows[0].crashFreeSessionRate,.5);assert.equal(report.releaseStability.rows[0].crashFreeUserRate,0);assert.equal(report.releaseStability.projects[0].denominators.releaseLess,1);assert.equal(report.metadata.dropped.clientDiscardedErrors,7);
  const both=await json(url('UTC',p.id+','+other.id));assert.equal(both.volume.events,5);assert.equal(both.volume.affectedUsers,2,'Project hashes never merge people across projects');assert.equal((await json(url('UTC',p.id+','+other.id)+'&team='+encodeURIComponent('Synthetic reporting team'))).volume.events,4);
  const wire=JSON.stringify(report);assert.ok(!wire.includes('synthetic-report-user'));assert.ok(!wire.includes('user_key'));
  const exported=await req(url()+'&format=json&download=1');assert.ok(exported.headers.get('content-disposition'));assert.deepEqual((await exported.json()).volume,report.volume);const csv=await req(url()+'&format=csv');assert.equal(csv.status,200);assert.match(csv.headers.get('content-type'),/text\/csv/);assert.ok((await csv.text()).includes('"volume.events","4"'));
  for(const [field,value] of [['timeZone','not-a-zone'],['from','-1'],['to',String(from)]]){const query=new URL(url(),'https://synthetic.test');query.searchParams.set(field,value);const response=await req(query.pathname+query.search);assert.equal(response.status,400);await response.body?.cancel()}
  assert.equal((await req(url(),'GET',undefined,{Cookie:''})).status,401);const agent=await json(root+'/keys','POST',{kind:'agent'});assert.equal((await req(url(),'GET',undefined,{Cookie:'',Authorization:'Bearer '+agent.key})).status,403);
  await reportWorkbench(context.origin,p.id,from,to,{total:report.volume.events,ids:sent.filter(row=>row.project===p.id).map(row=>row.event_id).sort(),noRelease:sent.find(row=>row.type==='ReportNoRelease').event_id,noReleaseReceived:from+2*hour});
  const allDrop={id:'drop',email:'drop',username:'drop',ip_address:'drop'},current=await json(root+'/identity-policy'),preview=await json(root+'/identity-policy/preview','POST',{policy:allDrop});await json(root+'/identity-policy','PUT',{revision:current.revision,policy:allDrop,token:preview.token});report=await json(url());assert.equal(report.volume.events,4);assert.equal(report.volume.affectedUsers,null);assert.equal(report.volume.unattributedEvents,4);assert.match(report.users.projects[0].reason,/policy: drop/);
  // Timestamp fixtures are synthetic historical probes; retire their projects
  // through the public custody door before another journey archives this Worker.
  for(const project of [p,other]){const base='/api/projects/'+project.id,plan=await json(base+'/erasure');await followErasure(json,await json(base+'/erasure','POST',{confirm:project.id,planHash:plan.planHash}))}
  console.log('[FIND-003] exact retained totals, saved-query read-back and widget equality, DST calendar buckets, history exclusions, acknowledgement and resolution quantiles, ownership, SDK-008 identity policy, SDK-005 health, no-release, discards and JSON and CSV public report doors passed');
 }finally{await worker?.stop()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await reportsFlow();
