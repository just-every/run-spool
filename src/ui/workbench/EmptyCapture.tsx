import { useState } from 'react';
import { serverRefusal } from '../../domain/reports/intake';
import { api } from './client';
import type { CaptureOutcomes } from './captureStatus';
import { receiptLabel, requiresRelease } from './CaptureReceipts';
import { hrefFor } from './location';
import { useLiveRead } from './useLiveRead';

export function EmptyCapture({ project, revision, onConnect }: { project: string; revision: number; onConnect: () => void }) {
  const [outcomes, setOutcomes] = useState<CaptureOutcomes | null>(null);
  const [failed, setFailed] = useState(false);
  useLiveRead(async (signal, background) => {
    try {
      const next = await api(`/api/projects/${encodeURIComponent(project)}/outcomes`, 'GET', undefined, { background });
      if (!signal.aborted) { setOutcomes(next); setFailed(false); }
    } catch { if (!signal.aborted) setFailed(true); }
  }, [project, revision]);
  const rejected = outcomes?.rows.filter(({ reason, count }) => count > 0 && (serverRefusal(reason) || ['unauthorized', 'storage_failure', 'conflict'].includes(reason)));
  if (rejected?.length) return <section className="empty-state">
    <h2>Spool rejected incoming events</h2>
    <p>{failed ? 'Last known capture receipts' : 'In the last 24 hours'}</p>
    <ul>{rejected.map(({ reason, count }) => <li key={reason}>{receiptLabel(reason)} · {count}</li>)}</ul>
    {rejected.some(({ reason }) => requiresRelease(reason)) && <p>Check the release and build in your app. <a className="inline-link" href={hrefFor(project, 'releases')}>Register the matching pair</a>, then reproduce the error. Registration cannot recover rejected events.</p>}
    <div className="button-row"><button className="primary-button" onClick={onConnect}>Check capture receipts</button></div>
  </section>;
  if (failed) return <section className="empty-state"><h2>Capture receipts unavailable</h2><button className="primary-button" onClick={onConnect}>Check capture</button></section>;
  if (!outcomes) return <p role="status">Checking capture receipts…</p>;
  return <section className="empty-state"><EmptyStackDrawing />
    <h2><span className="mark">Waiting for the first error</span></h2>
    <p>Spool groups incoming errors here so you can see what broke and where. Your agent can connect error reporting in your application’s code.</p>
    <div className="button-row"><button className="primary-button" onClick={onConnect}>View connection instructions</button></div>
  </section>;
}

/** Ink drawing of blank stacked stack cards: nothing captured yet. */
function EmptyStackDrawing() {
  return <svg className="empty-illustration" viewBox="0 0 340 220" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M150 12v22M112 30l14 16M188 30l-14 16" />
    <rect x="98" y="62" width="200" height="104" rx="10" strokeDasharray="7 6" />
    <rect x="74" y="80" width="200" height="104" rx="10" strokeDasharray="7 6" />
    <rect x="44" y="98" width="200" height="110" rx="10" fill="var(--paper-raised)" strokeWidth="3" />
    <path d="M66 124h150" strokeWidth="6" /><path d="M66 150h118M66 172h82" />
  </svg>;
}
