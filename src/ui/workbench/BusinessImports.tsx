import { useRef, useState } from 'react';
import { useLiveRead } from './useLiveRead';
import { Details } from './Details';
import type { Request, Run } from './shared';

type RuleReceipt = {
  pending: number;
  created: number;
  items: { id: string; name: string; status: string; omissions: { path: string; reason: string }[] }[];
};

type BusinessImportState = {
  configured: boolean;
  enabled: boolean;
  keys: { kid: string; revoked: boolean }[];
  historyCursor?: string;
  history: { undo?: {available:boolean}; planId: string; jobId: string; namespace: string; fingerprint: string; state: string; caption: string; sentry?: { rules: RuleReceipt } }[];
};

export function BusinessImports({ request, run, busy }: { request: Request; run: Run; busy: boolean }) {
  const [state, setState] = useState<BusinessImportState | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const stateLoaded = useRef(false); stateLoaded.current = state !== null;
  const path = '/api/imports/business';
  const disabled = busy || pending;

  // Read quietly while the tab is visible; a read that began before an action never replaces what the action showed.
  const generation = useRef(0);
  const [cursors,setCursors]=useState<string[]>([]);
  const cursor=cursors.at(-1);
  const page=(after?:string)=>request(path+'?pages=1'+(after?'&cursor='+encodeURIComponent(after):''));
  async function load() {setState(await page(cursor));}
  async function save(body:unknown) {
    const updated=await request(path+'?pages=1','POST',body);
    setCursors([]);setState(updated);
  }
  async function navigate(next:string[]) {
    const result=await page(next.at(-1));
    setCursors(next);setState(result);
  }
  useLiveRead(async signal => {
    const started = generation.current;
    try {
      const next = await page(cursor);
      if (signal.aborted || started !== generation.current) return;
      setState(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    } catch (error) { if (!signal.aborted && !stateLoaded.current) setProblem((error as Error).message); }
  }, [request,cursor]);
  function perform(work: () => Promise<unknown>) {
    return run(async () => {
      setPending(true); setProblem(''); generation.current++;
      try { await work(); }
      catch (error) { setProblem((error as Error).message); throw error; }
      finally { generation.current++; setPending(false); }
    });
  }

  return <section className="evidence"><div className="data-row">
    <strong>Business imports</strong>
    <span>{state ? state.enabled ? 'Enabled' : 'Off' : 'Loading…'}</span>
    <Details title="Business imports">
      <p>Approving your Business agent enables imports unless you turn them off here. The agent must have import access.</p>
      {problem && <p role="alert">{problem}</p>}
      {pending && <p role="status">Working…</p>}
      {state && <>
        {!state.configured && <p>Owner-claim trust configuration is required before enabling business imports. <a href="/docs/business-import-trust">Configure Business import trust</a>. Without Business trust, the installation owner can still import an organization export from the checkout: <a href="/docs/business-import-trust#import-as-the-owner-without-business-trust">import as the owner</a>.</p>}
        <button className="text-button" disabled={disabled || (!state.configured && !state.enabled)} onClick={() => void perform(async () => {
          await save({ enabled: !state.enabled });
        })}>{state.enabled ? 'Disable business imports' : 'Enable business imports'}</button>
        <h3>Trusted keys</h3>
        {!state.keys.length && <p>No trusted business keys configured.</p>}
        {state.keys.map(key => <div className="data-row" key={key.kid}>
          <code>{key.kid}</code><span>{key.revoked ? 'Revoked' : 'Trusted'}</span>
          {!key.revoked && <button className="text-button" disabled={disabled} aria-label={`Revoke trusted key ${key.kid}`} onClick={() => void perform(async () => {
            await save({ enabled: state.enabled, revokedKids: [...state.keys.filter(row => row.revoked).map(row => row.kid), key.kid] });
          })}>Revoke key</button>}
        </div>)}
        <h3>Import history</h3>
        {!state.history.length && <p>No business imports yet.</p>}
        {state.history.map(job => <div className="data-row" key={job.jobId}>
          <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <p>{job.caption}</p>
            <p><code>{job.namespace}</code></p>
            {job.sentry?.rules && job.sentry.rules.items.length > 0 && <>
              <h4>Sentry alert rules</h4>
              <p>{job.sentry.rules.pending > 0 && <span>{job.sentry.rules.pending} awaiting approval. </span>}
                {job.sentry.rules.created > 0 && <span>{job.sentry.rules.created} created.</span>}</p>
              <ul>{job.sentry.rules.items.map(rule => <li key={rule.id}>
                <strong>{rule.name}</strong> <span>{rule.status}</span>
                {rule.omissions.length > 0 && <ul>{rule.omissions.map(({ reason, path }, index) =>
                  <li key={index}>{reason} <code>{path}</code></li>)}</ul>}
              </li>)}</ul>
              {job.sentry.rules.pending > 0 && <p>A complete rule is on as soon as you create it. The others stay off until you finish them in Alerts → Rules.</p>}
              {job.sentry.rules.pending > 0 && <button className="text-button" disabled={disabled} onClick={() => void perform(async () => {
                await request(`${path}/${encodeURIComponent(job.planId)}/alert-rules`, 'POST', { fingerprint: job.fingerprint });
                await load();
              })}>Create these rules</button>}
            </>}
          </div>
          <span>{job.state}</span>
          {(job.state === 'completed' || job.state === 'undoing') && <button className="text-button" disabled={disabled || job.undo?.available===false} aria-label={`Undo import ${job.caption}`} onClick={() => void perform(async () => {
            await request(`${path}/${encodeURIComponent(job.planId)}/undo`, 'POST');
            await load();
          })}>Undo</button>}
        </div>)}
        {!!cursors.length && <button disabled={disabled} onClick={()=>void perform(()=>navigate(cursors.slice(0,-1)))}>Newer imports</button>}
        {state.historyCursor && <button disabled={disabled} onClick={()=>void perform(()=>navigate([...cursors,state.historyCursor!]))}>Older imports</button>}
        {state.history.some(job => job.state === 'undoing') && <p>Undo is in progress. Click Undo again to continue.</p>}
      </>}
    </Details>
  </div></section>;
}
