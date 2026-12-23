import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { api } from './client';
import { hrefFor } from './location';
import { useLiveRead } from './useLiveRead';

type Alert = { delivery: string; issue: string | null; title: string; since: number; why: string; next: string };
type Project = { id: string; name: string; undelivered?: { count: number; alerts: Alert[] } };

/** Alerts of every project that did not reach anybody: which, since when, why and what to do. */
export function UndeliveredAlerts({ projects }: { projects: Project[] }) {
  const [rows, setRows] = useState(projects);
  useEffect(() => setRows(projects), [projects]);
  // The workspace has just read the projects; only the quiet reads that follow are made here.
  useLiveRead(async (signal, background) => {
    if (!background) return;
    try { const next = await api('/api/projects', 'GET', undefined, { background: true }); if (!signal.aborted) setRows(next); } catch { /* The last known list stays. */ }
  }, []);
  const waiting = rows.filter(row => row.undelivered);
  if (!waiting.length) return null;
  return <section className="callout status-notice" aria-labelledby="undelivered-title"><h2 id="undelivered-title">Alerts that may not have reached anybody</h2>
    {waiting.map(({ id, name, undelivered }) => <div key={id}>{undelivered!.alerts.map(alert => <div key={alert.delivery}>
      <p><strong>{alert.issue ? <Link to={hrefFor(id, 'issues', alert.issue) as any}>{alert.title}</Link> : alert.title}</strong>{name} · since <time dateTime={new Date(alert.since).toISOString()}>{new Date(alert.since).toLocaleString()}</time></p>
      <p>{alert.why} {alert.next}</p></div>)}
      {undelivered!.count > undelivered!.alerts.length && <p>{name}: {undelivered!.count - undelivered!.alerts.length} more, listed in Alerts under Needs attention.</p>}
    </div>)}
  </section>;
}
