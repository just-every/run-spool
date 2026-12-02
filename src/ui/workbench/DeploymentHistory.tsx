import branding from '../../branding.json';
import { releaseLabel, buildLabel } from './releaseLabels';
import { actorReference } from './references';
import { Details } from './Details';
import { useEffect,useState } from 'react';
import { date,Field,type Request,type Run } from './shared';
export function DeploymentHistory({project,releases,request,run,busy}:{project:string;releases:any[];request:Request;run:Run;busy:boolean}) {
 const [rows,setRows]=useState<any[]>([]),[destinations,setDestinations]=useState<any[]>([]),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const [id,setId]=useState(''),[release,setRelease]=useState(''),[environment,setEnvironment]=useState('production'),[commit,setCommit]=useState(''),[previous,setPrevious]=useState(''),[commits,setCommits]=useState(''),[repository,setRepository]=useState(''),[destination,setDestination]=useState(''),[deadline,setDeadline]=useState('');
 const [selected,setSelected]=useState(''),[state,setState]=useState('progress'),[exposure,setExposure]=useState('10'),[rollback,setRollback]=useState(''),[message,setMessage]=useState('');
 const base=`/api/projects/${encodeURIComponent(project)}/deployments`;
 async function load(){try{const [history,choices]=await Promise.all([request(base+'?display=readable'),request(`/api/projects/${encodeURIComponent(project)}/alerting/deployment-options`)]);setRows(history.rows);setDestinations(choices.rows);setError('');setLoaded(true)}catch(e){setError((e as Error).message)}}
 useEffect(()=>{setLoaded(false);void load()},[project]);
 const target=releases.find(r=>r.name===release);
 return <section className="evidence" id="deployment-history"><h2>Deployment history</h2><Details title="Deployment tracking"><p>Record deployment observations from CI or by hand. If no final outcome arrives by the deadline, {branding.name} marks it overdue and tries to notify the selected email destination once.</p></Details>
 <form className="form-grid" onSubmit={e=>{e.preventDefault();void run(async()=>{await request(base,'POST',{id,release,build:target?.build,environment,commitSha:commit,previousCommit:previous||null,includedCommits:commits.split(/[\s,]+/).filter(Boolean),repository,startedAt:new Date().toISOString(),deadline:new Date(deadline).toISOString(),destination});setMessage('Deployment started.');await load()})}}>
 <Field label="Deployment ID" required value={id} onChange={e=>setId(e.target.value)} />
 <label className="form-field">Deployment release<select aria-label="Deployment release" required value={release} onChange={e=>setRelease(e.target.value)}><option value="">Choose release</option>{releases.map(r=><option key={r.name} value={r.name}>{r.name}</option>)}</select></label>
 <Field label="Environment" required value={environment} onChange={e=>setEnvironment(e.target.value)} />
 <Field label="Repository HTTPS URL" required type="url" value={repository} onChange={e=>setRepository(e.target.value)} />
 <Field label="Deployment commit SHA" required value={commit} onChange={e=>setCommit(e.target.value)} />
 <Field label="Previous commit SHA (optional)" value={previous} onChange={e=>setPrevious(e.target.value)} />
 <label className="form-field">Included commit SHAs, oldest first<textarea required value={commits} onChange={e=>setCommits(e.target.value)} /></label>
 <Field label="Owner deadline" required type="datetime-local" value={deadline} onChange={e=>setDeadline(e.target.value)} />
 <label className="form-field">Deadline email destination<select aria-label="Deadline email destination" required value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Choose configured destination</option>{destinations.map(d=><option key={d.id} value={d.id}>{d.label??d.id}</option>)}</select></label>
 {!destinations.length&&loaded&&<p>Configure an email destination in Alerts before starting a deployment.</p>}<button className="primary-button" disabled={busy||!target}>Start deployment</button></form>
 {rows.some(r=>!r.historical)&&<form className="form-grid" onSubmit={e=>{e.preventDefault();void run(async()=>{await request(`${base}/${encodeURIComponent(selected)}/callbacks`,'POST',{callback:crypto.randomUUID(),state,exposure:Number(exposure),at:new Date().toISOString(),...(state==='rolled_back'?{rollbackRelease:rollback}:{})});setMessage('Deployment outcome recorded.');await load()})}}>
 <label className="form-field">Deployment to update<select aria-label="Deployment to update" required value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose deployment</option>{rows.filter(r=>!r.historical).map(r=><option key={r.id} value={r.id}>{r.id} · {r.environment}</option>)}</select></label>
 <label className="form-field">Deployment outcome<select aria-label="Deployment outcome" value={state} onChange={e=>setState(e.target.value)}><option value="progress">Progress</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option><option value="rolled_back">Rolled back</option></select></label>
 <Field label="Exposure percent" type="number" min="0" max="100" required value={exposure} onChange={e=>setExposure(e.target.value)} />
 {state==='rolled_back'&&<label className="form-field">Rollback target release<select aria-label="Rollback target release" required value={rollback} onChange={e=>setRollback(e.target.value)}><option value="">Choose release</option>{releases.map(r=><option key={r.name} value={r.name}>{r.name}</option>)}</select></label>}
 <button className="primary-button" disabled={busy}>Record deployment outcome</button></form>}
 {message&&<p role="status">{message}</p>}{error&&<div role="alert"><p>{error}</p><button className="text-button" onClick={()=>void load()}>Retry deployment history</button></div>}
 {!loaded&&!error&&<p role="status">Loading deployment history…</p>}{loaded&&!rows.length&&<p>No deployment runs recorded.</p>}
 {rows.map(row=><article className="deployment-record" key={row.id} style={{borderTop:'1px solid var(--line)',paddingBlock:'1rem',overflowWrap:'anywhere'}}><h3>{row.id} · {row.environment} · {row.steps.at(-1)?.state.replaceAll('_',' ')}</h3><p>{releaseLabel(row.release)} · build {buildLabel(row.build)}{row.historical?' · Restored history; callbacks and notifications are disabled.':''}</p><p>Started {date(row.started_at)} · owner deadline {date(row.deadline)}</p><p>Actor {actorReference(row.actorReference)} · <a href={row.repository} rel="noreferrer" target="_blank">Repository</a></p><details><summary>Included commits ({row.includedCommits.length})</summary><p>Previous: <code>{row.previous_commit??'Not supplied'}</code></p><ol>{row.includedCommits.map((sha:string)=><li key={sha}><code>{sha}</code></li>)}</ol><p>Caller recorded; repository ancestry has not been read back.</p></details><ol>{row.steps.map((step:any)=><li key={step.callback}><strong>{step.state.replaceAll('_',' ')}</strong> · {step.exposure}% exposure · {date(step.occurred)} · {actorReference(step.actorReference)}{step.rollback_release?` · rollback target ${step.rollback_release}`:''}</li>)}</ol>{row.notice&&<p>Deadline notice: {row.notice.state.replaceAll('_',' ')} · {date(row.notice.updated)}. A timeout records an overdue callback; deployment failure remains unconfirmed.</p>}</article>)}
 </section>;
}
