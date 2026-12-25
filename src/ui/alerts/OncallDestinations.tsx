import branding from '../../branding.json';
import { useState } from 'react';
import { Field } from '../workbench/shared';
import { alertApi } from './client';

const empty={label:'On call',endpoint:'',service:'',environment:'production',key:''};
export function OncallDestinations({project,rows,refresh,onReviewed}:{project:string;rows:any[];refresh:()=>void;onReviewed:(destination:string,testId:string,reviewedAt:number)=>void}) {
 rows=rows.filter(row=>row.kind==='oncall');
 const root=`/api/projects/${project}/alerting/destinations`;
 const [editing,setEditing]=useState<string|null>(null),[draft,setDraft]=useState(empty),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const field=(key:keyof typeof empty)=>({value:draft[key],disabled:busy,onChange:(event:React.ChangeEvent<HTMLInputElement>)=>setDraft({...draft,[key]:event.target.value})});
 const clear=()=>{setEditing(null);setDraft(empty)};
 const act=async(work:()=>Promise<string>)=>{setBusy(true);setError('');setMessage('');try{setMessage(await work());refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const save=()=>act(async()=>{
  const {key,...connection}=draft,saved=await alertApi(root+(editing?'/'+editing:''),editing?'PUT':'POST',{kind:'oncall',...connection,...key?{key}:{}});
  const moved=editing&&saved.id!==editing;clear();
  return moved?'Oncall connection changed. Its rules are off until the new connection passes a reviewed test.':'Oncall saved. Test it, review the result, then choose it in a rule.';
 });
 const test=(id:string)=>act(async()=>{try{return (await alertApi(`${root}/${id}/test`,'POST',{})).message}catch(e){refresh();throw e}});
 const review=(row:any)=>act(async()=>{const {reviewedAt}=await alertApi(`${root}/${row.id}/review`,'POST',{testId:row.test.id});onReviewed(row.id,row.test.id,reviewedAt);return 'Test reviewed. Rules can now page through this destination.'});
 const remove=(row:any)=>{if(window.confirm(`Remove ${row.label}? Its rules turn off, and pages already open in Oncall must be closed there.`))void act(async()=>{await alertApi(`${root}/${row.id}`,'DELETE');clear();return 'Oncall destination removed. Its rules are off.'})};
 return <section className="evidence" id="oncall-destinations" aria-label="Oncall destinations"><h2>Oncall</h2>
  <p>Page the person on call when a rule matches. One open error is one page, however many rules match it. Resolving or ignoring the error in {branding.name} closes its alert in Oncall. If Oncall does not answer, {branding.name} keeps offering the page and mails the owner. <a href="https://github.com/just-every/run-spool/blob/main/docs/ALERT-DELIVERY.md#page-the-person-on-call">Oncall setup guide</a></p>
  <p>This project’s quiet hours hold these pages too. Leave quiet hours off if errors must wake someone.</p>
  {rows.length>0&&<ul className="alert-records">{rows.map(row=><li key={row.id}><div><strong>{row.label}</strong><p style={{overflowWrap:'anywhere'}}>{row.endpoint} · service {row.service} · {row.environment} · Key saved, not shown</p>{!row.configured&&<p className="callout">Delivery is blocked: this installation needs an alert destination hash key.</p>}{row.test&&<><p>{row.test.state} test · {row.test.detail}</p><p>{row.test.reviewed_at?'Passing result reviewed':'Result not reviewed'}</p></>}</div>
   <div className="button-row"><button className="text-button" disabled={busy||!row.configured} onClick={()=>void test(row.id)}>Test {row.label}</button>{row.test?.state==='passing'&&!row.test.reviewed_at&&<button className="text-button" disabled={busy} onClick={()=>void review(row)}>Review passing test for {row.label}</button>}
    <button className="text-button" disabled={busy} onClick={()=>{setEditing(row.id);setDraft({label:row.label,endpoint:row.endpoint,service:row.service,environment:row.environment,key:''});setError('');setMessage('')}}>Edit {row.label}</button><button className="text-button" disabled={busy} onClick={()=>remove(row)}>Remove {row.label}</button></div></li>)}</ul>}
  <h3>{editing?'Edit Oncall destination':'Connect Oncall'}</h3><p>In Oncall, open Integrations and add an Events API source for the service to page. Copy its address and private key here.</p>
  <form className="form-grid" onSubmit={event=>{event.preventDefault();void save()}}>
   <Field label="Oncall destination name" required maxLength={100} {...field('label')}/>
   <Field label="Oncall event address" type="url" required maxLength={400} placeholder="https://oncall.example.com/api/ingress/spool" {...field('endpoint')}/>
   <Field label="Oncall service ID" required maxLength={100} {...field('service')}/>
   <Field label="Oncall environment" required maxLength={100} {...field('environment')}/>
   <Field label="Oncall private key" type="password" required={!editing} minLength={32} maxLength={200} autoComplete="new-password" placeholder={editing?'Leave empty to keep the saved key':undefined} {...field('key')}/>
   <p className="muted">The key stays in this installation and is left out of reads, archives and exports. Agents cannot read it.</p>
   <div><button className="primary-button" disabled={busy}>{busy?'Working…':editing?'Save Oncall destination':'Connect Oncall'}</button>{editing&&<button className="text-button" type="button" disabled={busy} onClick={clear}>Cancel Oncall edit</button>}</div>
  </form>
  {error&&<p className="callout" role="alert">{error}</p>}{message&&<p className="callout" role="status">{message}</p>}
 </section>;
}
