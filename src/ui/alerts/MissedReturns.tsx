import {useState} from 'react';
import {alertApi} from './client';
import {ruleConfig} from './RuleSummary';

/** Offers to add returns to each rule that tells of new errors only. Nothing changes until it is pressed. */
export function MissedReturns({project,rules,refresh}:{project:string;rules:any[];refresh:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[added,setAdded]=useState('');
 async function add(rule:any){
  setBusy(true);setError('');setAdded('');
  try{
   await alertApi(`/api/projects/${project}/alerting/rules/${rule.id}`,'PUT',{name:rule.name,enabled:true,channel:rule.channel,destination:rule.destination,
    kinds:[...JSON.parse(rule.kinds),'regression'],windowMs:rule.window_ms,threshold:rule.threshold,revision:rule.revision,config:ruleConfig(rule)});
   setAdded(`“${rule.name}” now also tells you when a fixed error comes back.`);
  }catch(failure){setError((failure as Error).message);}finally{setBusy(false);refresh();}
 }
 return <>
  {rules.filter(rule=>rule.misses_returns).map(rule=><section className="callout" key={rule.id} aria-label={`Returning errors: ${rule.name}`}>
   <strong>“{rule.name}” does not tell you when a fixed error comes back.</strong>
   <p>It tells of new errors. Adding returns keeps its destination, filters and timing.</p>
   <button type="button" className="text-button" disabled={busy} onClick={()=>void add(rule)}>Add returning errors</button>
  </section>)}
  {added&&<p role="status">{added}</p>}{error&&<p role="alert" className="callout">{error}</p>}
 </>;
}
