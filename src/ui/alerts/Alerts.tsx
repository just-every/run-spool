import branding from '../../branding.json';
import { EmailAlert } from './EmailAlert';
import { plural } from '../workbench/readable';
import {AlertControls} from './AlertControls';
import {NeedsAttention} from './NeedsAttention';
import { useEffect, useState } from 'react';
import { AlertRules } from './AlertRules';
import { MissedReturns } from './MissedReturns';
import { AlertDestinations } from './AlertDestinations';
import { OncallDestinations } from './OncallDestinations';
import { AlertDeliveries } from './AlertDeliveries';
import { alertApi, date, status } from './client';
import { useDraft } from '../workbench/shared';

const noticeWords:Record<string,string>={accepted:'accepted for delivery',posted:'posted',delivered:'delivered',queued:'not sent yet',pending:'not sent yet',blocked:'stopped before sending (the Delivery log says why)',uncertain:'may not have arrived (not sent again by itself)',sending:'being sent',rejected:'refused by the mail or chat service, so nobody got it',retrying:'not sent yet (waits for another try)',snoozed:'held back by a snooze',cancelled:'given up because its rule or its data changed',local_only:'not sent, because this copy sends no email'};
const noticeStates=(states:string)=>Object.entries(JSON.parse(states) as Record<string,number>).map(([state,count])=>`${count} ${plural(count,'notice')} ${noticeWords[state]??status(state).toLowerCase()}`).join(' · ');
import './alerts.css';
export function Alerts({project,onIssue,mailSuppressed=false}:{project:string;onIssue:(id:string)=>void;mailSuppressed?:boolean}) {
 const [tab,setTab]=useDraft(`${project}.alert-tab`,'feed'),[data,setData]=useState<any>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 const refresh=()=>setRevision(r=>r+1);
 function destinationReviewed(destination:string,testId:string,reviewedAt:number){
  setData((current:any)=>current?.project===project?{
   ...current,destinations:{...current.destinations,rows:current.destinations.rows.map((row:any)=>
    row.id===destination&&row.test?.id===testId?{...row,test:{...row.test,reviewed_at:reviewedAt}}:row)},
  }:current);
  refresh();
 }
 useEffect(()=>{let live=true;setData((current:any)=>current?.project===project?current:null);setError('');Promise.all([alertApi(`/api/projects/${project}/alerts`),alertApi(`/api/projects/${project}/alerting/rules`),alertApi(`/api/projects/${project}/alerting/destinations`),alertApi(`/api/projects/${project}/alerting/deliveries`),alertApi(`/api/projects/${project}/alerting/gaps`)]).then(([feed,rules,destinations,deliveries,gaps])=>live&&setData({project,feed,rules,destinations,deliveries,gaps})).catch(e=>live&&setError(e.message));return()=>{live=false}},[project,revision]);
 const ready=data?.project===project;
 return <div className="alerts-view"><nav className="alert-tabs" aria-label="Alert views">{[['feed','Alert feed'],['rules','Rules'],['deliveries','Delivery log'],['attention','Needs attention'],['controls','Digests and snoozes']].map(([id,label])=><button key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}<button className="text-button" onClick={refresh}>Refresh alerts</button></nav>
 {mailSuppressed&&<p className="callout local-mail-note">This copy runs only on this computer and sends no email, even when a rule is on. New errors still show here and in Issues. To be told by email, <a className="inline-link" href="https://run-spool.com/docs/hosting">put {branding.name} online</a>.</p>}
 {error?<p className="callout" role="alert">{error}</p>:!ready?<p role="status">Loading saved alerts…</p>:<>
 {tab==='feed'&&<section className="evidence"><h2>Alert feed</h2><p>New issues, regressions, reactivations and configured window alerts from accepted evidence.</p>{!data.feed.length?<p>No alert facts have been recorded for this project.</p>:<ul className="alert-records">{data.feed.map((row:any)=>{const payload=row.payload?JSON.parse(row.payload):null;return <li key={row.id}><div><strong>{status(row.kind)}</strong><p>{payload?.title??'Issue evidence'}</p><p>{date(row.created)}{payload?.release?` · release ${payload.release.name}`:''}</p>{payload?.metric&&<p>{payload.metric.reason} · {payload.metric.from} → {payload.metric.to}</p>}{payload?.window&&!payload?.metric&&<p>{payload.window.count} accepted occurrences / {payload.window.durationMs/60000} minutes; threshold {payload.window.threshold}</p>}<p>{row.delivery_count?noticeStates(row.delivery_states):<>Nobody was told. <button className="text-button" onClick={()=>setTab('rules')}>Add an email alert</button></>}</p></div>{row.issue&&<button className="text-button" onClick={()=>onIssue(row.issue)}>Open issue</button>}</li>})}</ul>}{data.gaps.map((gap:any)=><p className="callout" key={gap.id}>Spike history unavailable after retention at {date(gap.created)}. A partial window was skipped.</p>)}</section>}
 {tab==='rules'&&<>
 <MissedReturns key={project+'-returns'} project={project} rules={data.rules} refresh={refresh}/>
 <details className="alert-rule-management">
  <summary>Manage destinations and rules</summary>
  <AlertDestinations key={project+'-destinations'} project={project} rows={data.destinations.rows} configuration={data.destinations.configuration} refresh={refresh} onReviewed={destinationReviewed}/>
  <OncallDestinations key={project+'-oncall'} project={project} rows={data.destinations.rows} refresh={refresh} onReviewed={destinationReviewed}/>
  <AlertRules key={project} project={project} rules={data.rules} destinations={data.destinations.rows} refresh={refresh}/>
 </details>
 <EmailAlert key={project+'-email'} project={project} refresh={refresh} tested={data.destinations.rows.find((row:any)=>row.channel==='mail'&&row.recipient&&row.test?.state==='passing'&&!row.test.reviewed_at&&!data.rules.some((rule:any)=>rule.destination===row.id))}/>
 </>}
 {tab==='controls'&&<AlertControls key={project} project={project} feed={data.feed} rules={data.rules} destinations={data.destinations.rows.filter((d:any)=>d.kind!=='target')}/>}
 {tab==='attention'&&<NeedsAttention onControls={()=>setTab('controls')} key={project} project={project} destinations={data.destinations.rows.filter((d:any)=>d.kind!=='target'&&d.kind!=='oncall')}/>}
 {tab==='deliveries'&&<AlertDeliveries key={project} project={project} rows={data.deliveries} refresh={refresh}/>}
 </>}
 </div>;
}
