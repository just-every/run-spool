import {mkdir} from 'node:fs/promises';
import {launchBrowser} from './browser-launch.mjs';
import AxeBuilder from '@axe-core/playwright';
import {followErasure} from './project-erasure/follow.mjs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {importSource} from './source-import.mjs';
import {startTestWorker} from './worker.mjs';
import {signIn} from './auth.mjs';
import {reportSuppressionFlow} from './report-suppression.mjs';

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

// Daily report facts use the same completed minute boundaries as the form.
export async function reportIntakeFlow(){
 const {intakeSummary}=await importSource(new URL('../src/domain/reports/intake.ts',import.meta.url));
 const from=Date.UTC(2026,4,1),to=from+86400000,project='paper';
 const report=(accepted=0,refused=0,duplicate=0)=>({
  scope:{projects:[project]},window:{from,to},generatedAt:to,
  backlog:{newIssues:0,excludedIssues:[],end:{excluded:0}},volume:{events:accepted,issues:accepted?1:0},
  metadata:{bounds:{complete:true},outcomeWindow:{from,to},retention:[{appliedCutoff:null}],
   intake:{lastReceived:accepted?to-1:from-1,lastRefusedMinute:refused?from:null,historicalEvents:0},
   outcomes:Object.entries({accepted,unregistered_release_or_build:refused,duplicate}).filter(([,n])=>n).map(([reason,count])=>({project,reason,count})),
   dropped:{serverRefused:refused,filtered:0,clientDiscardedErrors:0,nativeClientDropped:0}},
 });
 const silent=intakeSummary(report());
 assert.equal(silent.status,'silent');assert.equal(silent.intake.lastReceived,from-1);
 const empty=report();empty.metadata.intake.lastReceived=null;
 assert.equal(intakeSummary(empty).status,'silent');
 empty.metadata.outcomes.push({project,reason:'session_stored',count:1});
 assert.equal(intakeSummary(empty).status,'unknown','a session receipt cannot establish error intake');
 assert.equal(intakeSummary(report(2)).status,'repeats');
 assert.equal(intakeSummary(report(0,1)).status,'refused');
 assert.equal(intakeSummary(report(0,0,1)).status,'retries');
 const mixed=intakeSummary(report(2,1));
 assert.equal(mixed.status,'mixed');assert.equal(mixed.accepted,2);
 assert.deepEqual(mixed.refusals,[{project,reason:'unregistered_release_or_build',count:1}]);
 for(const change of [
  r=>r.metadata.bounds.complete=false,r=>r.bounds={complete:false},r=>r.bounds={complete:true,rows:2,limit:1},
  r=>r.omission={projects:1},r=>r.metadata.dropped.serverRefused++,r=>r.metadata.intake.lastReceived=to,
  r=>r.generatedAt=to-1,r=>r.window.from++,r=>r.metadata.retention[0].appliedCutoff=from+1,
  r=>r.backlog.end.excluded++,r=>r.metadata.intake.historicalEvents++,r=>r.volume.events--,
  r=>r.metadata.dropped.clientDiscardedErrors++,r=>r.metadata.dropped.filtered++,
 ]){
  const partial=report(2,1);change(partial);
  const result=intakeSummary(partial);
  assert.equal(result.status,'unknown',String(change));assert.equal(result.refusals.length,1);
 }
 const missing=report();delete missing.metadata.outcomes;assert.equal(intakeSummary(missing).status,'unknown');
 const first=report(1);first.backlog.newIssues=1;assert.equal(intakeSummary(first),null);
 const team=report(2,1);team.scope.projects.push('ink');assert.equal(intakeSummary(team),null);
}

// Offline report ledger. One project has repeated cycles while the same
// identifier in the other project has no reliable lifetime at all.
export async function reportHistoryFlow(){
 await reportIntakeFlow();
 const source=name=>importSource(new URL('../src/domain/'+name+'.ts',import.meta.url));
 const {reportHistory}=await source('reports/history');
 const {reportWindow,reportBuckets,reportBucketAt}=await source('reports/window');
 const {historySummary}=await source('reports/history-summary');
 const {reportExport,historyCsv,HistoryExportError}=await source('reports/export');
 const {itemExport}=await source('dashboards/export');
 const from=Date.parse('2026-03-07T05:00:00Z'),hour=3600000,at=h=>from+h*hour;
 const window=reportWindow({from,to:at(71),timeZone:'America/New_York'});
 const facts={issues:[],history:[],alerts:[],reviews:[],corrections:[],suppressions:[],suppressionActivity:[]};
 function issue(project,id,birth,state,changes){
  facts.issues.push({project,id,first_seen:at(birth),state});
  if(!changes)return;
  facts.history.push({project,kind:'capture_history_started',detail:JSON.stringify({issue:id}),created:at(birth)});
  for(const [h,change] of changes){
   if(change==='regression')facts.alerts.push({project,issue:id,kind:change,created:at(h)});
   else facts.history.push({project,kind:'triage',detail:JSON.stringify({issue:id,state:change}),created:at(h)});
  }
 }
 issue('north','repeat',1,'resolved',[[5,'resolved'],[25,'regression'],[26,'resolved'],[27,'resolved'],[46,'regression'],[47,'acknowledged'],[49,'resolved']]);
 issue('north','open',-12,'open',[]);
 issue('north','earlier',-30,'resolved',[[0,'resolved']]);
 issue('south','repeat',2,'open',null);
 issue('south','settled',-20,'resolved',[[-15,'resolved']]);
 issue('south','waiting',47,'open',[]);
 facts.reviews.push({project:'south',issue:'waiting',reviewed:at(49)});
 const receipts=[['north','repeat',1],['south','repeat',2],['north','repeat',25],['north','repeat',46],['south','waiting',47]];
 function calculate(projects){
  const selected=Object.fromEntries(Object.entries(facts).map(([key,rows])=>[key,rows.filter(row=>projects.includes(row.project))]));
  const buckets=reportBuckets(window),events=receipts.filter(([p])=>projects.includes(p));
  for(const [,,h] of events)reportBucketAt(buckets,at(h)).events++;
  const volume={events:events.length,issues:new Set(events.map(([p,id])=>p+'/'+id)).size};
  return {window,buckets,scope:{projects},volume,...reportHistory(selected,window,buckets)};
 }
 const report={...calculate(['north','south']),omission:{projects:0}};
 const before=structuredClone(report),download=await reportExport(report,'json').json();
 const summary=historySummary(download),{acknowledgement:ack,resolution}=summary;
 assert.deepEqual(report.buckets.map(r=>[(r.to-r.from)/hour,r.events,r.newIssues,r.regressions,r.resolutions]),[[24,2,1,0,2],[23,2,0,2,1],[24,1,1,0,1]]);
 assert.deepEqual(summary.totals,{events:5,newIssues:2,regressions:2,resolutions:4});
 assert.deepEqual([report.backlog.regressedIssues,report.backlog.resolvedIssues,summary.cycles],[1,2,4]);
 assert.deepEqual([report.backlog.start,report.backlog.end].map(r=>[r.open,r.resolved,r.excluded]),[[2,1,0],[2,3,1]]);
 assert.deepEqual([ack.count,ack.missing,ack.medianMs,ack.p90Ms],[1,3,hour,hour]);
 assert.deepEqual([resolution.count,resolution.missing,resolution.medianMs,resolution.p90Ms],[3,1,3*hour,4*hour]);
 const affected=groups=>groups.flatMap(g=>g.entries.map(r=>[r.project,r.issue,r.count]));
 assert.deepEqual(affected(ack.reasons),[['north','repeat',2],['south','waiting',1]]);
 assert.deepEqual(affected(summary.unavailable),[['south','repeat',1]]);
 const records=text=>{
  const [header,...lines]=text.split('\r\n'),keys=header.split(',');
  return lines.map(line=>Object.fromEntries(Array.from(line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g),([,value],index)=>[keys[index],value.replaceAll('""','"')])));
 };
 const sheet=records(await historyCsv(download).text());
 assert.deepEqual(sheet.filter(r=>r.record==='day').map(r=>[+r.events,+r.cycles_started,+r.resolutions]),[[2,1,2],[2,2,1],[1,1,1]]);
 assert.deepEqual(sheet.filter(r=>r.record==='timing').map(r=>[+r.count,+r.missing_cycles,+r.median_ms]),[[1,3,hour],[3,1,3*hour]]);
 assert.deepEqual(sheet.filter(r=>r.record==='missing_time').map(r=>[r.project,r.issue,+r.missing_cycles]),[['north','repeat',2],['south','waiting',1],['south','waiting',1]]);
 assert.deepEqual(sheet.filter(r=>r.record==='history_unavailable').map(r=>[r.project,r.issue,r.reason]),[['south','repeat',report.backlog.excludedIssues[0].reason]]);
 assert.deepEqual(download,{...before,bounds:download.bounds});
 assert.throws(()=>historyCsv({...download,bounds:{...download.bounds,complete:false}}),HistoryExportError);
 assert.deepEqual(report,before);
 const ordinary=Object.fromEntries(records(await reportExport(report,'csv').text()).map(r=>[r.field,r.value]));
 assert.equal(+ordinary['backlog.regressedIssues'],1);assert.equal(+ordinary['backlog.regressions'],2);
 assert.equal(+ordinary['durations.repair.count'],3);assert.equal(+ordinary['bounds.rows'],Object.keys(ordinary).length);

 const widgets=['north','south'].map(project=>({project,name:'Team, weekly',config:window,data:calculate([project])}));
 const savedDownload=await itemExport({kind:'report',name:'Two projects',omittedProjects:0,widgets},'json').json();
 const combined=records(await historyCsv(savedDownload).text());
 assert.deepEqual(combined.filter(r=>r.record==='window').map(r=>[r.projects,+r.cycles_started,+r.regressed_issues,+r.resolutions]),[['north',3,1,4],['south',1,0,0]]);
 assert.deepEqual(combined.filter(r=>r.record==='timing'&&r.projects==='south').map(r=>[r.median_ms,r.p90_ms,+r.missing_cycles]),[['','',1],['','',1]]);

 // The last complete 30-day slice has room for one more open issue when
 // saved, because the direct export counts its own bounds as fields.
 const month=reportWindow({from:Date.UTC(2026,0,1),to:Date.UTC(2026,0,31),timeZone:'UTC'});
 const open={issues:[],history:[],alerts:[],reviews:[],corrections:[],suppressions:[],suppressionActivity:[]};
 for(let n=1;n<=1627;n++){
  const id='open-'+n;
  open.issues.push({project:'north',id,first_seen:month.from,state:'open'});
  open.history.push({project:'north',kind:'capture_history_started',detail:JSON.stringify({issue:id}),created:month.from});
  if(n<1625)continue;
  const buckets=reportBuckets(month),data={window:month,buckets,...reportHistory(open,month,buckets)};
  const saved={kind:'report',name:'Month',omittedProjects:0,widgets:[{project:'north',name:'North',config:month,data}]};
  for(const format of ['csv','json']){
   const direct=reportExport(data,format);
   if(n===1625){
    assert.ok(direct.ok);
    const exported=format==='json'?(await direct.json()).backlog.newIssues:records(await direct.text()).find(r=>r.field==='backlog.newIssues').value;
    assert.equal(+exported,n);
   }else{
    assert.equal(direct.status,413);assert.ok(!direct.headers.has('content-disposition'));
    const problem=await direct.json();assert.ok(problem.matched>problem.limit);
   }
   if(n<=1626)assert.ok(itemExport(saved,format).ok);
   else assert.throws(()=>itemExport(saved,format),error=>error.status===413);
  }
 }
}

// Fixture timestamps are relocated only after real public writes have produced
// events and their actual history. No app clock, transport or database is mocked.
export async function reportsFlow(context){
 await reportHistoryFlow();
 await reportSuppressionFlow();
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
