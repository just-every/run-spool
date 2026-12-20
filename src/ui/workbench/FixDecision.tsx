import { useState } from 'react';

type Props = {
  repository:string;
  steps: string[];
  busy: boolean;
  decide: (action:'resend'|'reconcile',body:object)=>void;
};

export function FixDecision({ repository, steps, busy, decide }:Props) {
  const [evidence,setEvidence]=useState(''), [number,setNumber]=useState(''), [sha,setSha]=useState('');
  const pull=steps.includes('open_draft_pull_request'), file=steps.includes('commit_file'), branch=steps.includes('create_branch');
  const unknown=steps.includes('expired_lease') || !steps.length;
  const ready=/^[a-z][a-z0-9_]{0,63}$/.test(evidence) && !busy;
  const valid=!(pull||file||branch) || /^[a-f0-9]{40}$/.test(sha) && (!pull || /^[1-9]\d*$/.test(number));
  const result=pull?{number:Number(number),head:sha,url:`https://github.com/${repository}/pull/${number}`}:file?{commit:sha}:branch?{sha}:undefined;
  return <div>
    <p>{unknown?'An expired lease did not identify the effect. Inspect the repository before authorizing any retry.':
      'Check GitHub for '+steps.map(step=>step.replaceAll('_',' ')).join(', ')+'. Confirm every outcome, including token cleanup, before reconciling.'}</p>
    <label className="form-field">Evidence code<input value={evidence} disabled={busy} maxLength={64} placeholder="github_verified" onChange={e=>setEvidence(e.target.value)} /></label>
    {pull && <label className="form-field">Verified draft number<input inputMode="numeric" value={number} disabled={busy} onChange={e=>setNumber(e.target.value)} /></label>}
    {(pull||file||branch) && <label className="form-field">Verified {pull?'draft head':file?'file commit':'branch'} SHA (40 lowercase hex digits)<input value={sha} maxLength={40} disabled={busy} onChange={e=>setSha(e.target.value)} /></label>}
    <p>Authorize a resend only after checking for duplicate effects. A retry still needs permission and a new explicit request.</p>
    <div className="button-row">
      <button className="text-button" disabled={!ready||unknown||!valid} onClick={()=>decide('reconcile',{state:'accepted',evidence,result})}>Reconcile accepted</button>
      <button className="text-button" disabled={!ready} onClick={()=>decide('resend',{evidence})}>Authorize resend</button>
    </div>
  </div>;
}
