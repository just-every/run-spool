import { useEffect, useState } from 'react';
import type { Better, Report } from '../../domain/dry-run/report';
import { api } from './client';
import { date } from './dates';

/** One dry run: the old service's history beside what Spool would have done with it. */
export function DryRunView({ project, id }: { project: string; id: string }) {
  const [report, setReport] = useState<Report | null>(null), [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api(`/api/projects/${encodeURIComponent(project)}/dry-runs/${encodeURIComponent(id)}`)
      .then(value => { if (active) setReport(value); }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [project, id]);
  // A link to one case arrives before its row exists.
  useEffect(() => { if (report && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [report]);
  if (error) return <section className="evidence"><p role="alert">{error}</p></section>;
  if (!report) return <section className="evidence"><p role="status">Loading dry run…</p></section>;
  const { source, period, ran_at, measures, all, not_compared } = report;
  const better = (value: Better) => value === 'old' ? source : value === 'new' ? 'Spool' : value === 'same' ? 'Same' : 'Not ranked';
  return <>
    <section className="evidence">
      <h2>{report.headline}</h2>
      <p>{date(Date.parse(period.from))} to {date(Date.parse(period.to))}. Spool replayed this history on {date(Date.parse(ran_at))} with the rules this project had then. It sent nothing and changed nothing else in Spool.</p>
      {measures.length > 0 && <div className="table-region"><table className="data-table dry-run-cases"><thead><tr><th scope="col">Measure</th><th scope="col">{source}</th><th scope="col">Spool</th><th scope="col">Did better</th></tr></thead><tbody>
        {measures.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td data-label={source}>{row.old ?? '—'}</td><td data-label="Spool">{row.new}</td><td data-label="Did better">{better(row.better)}</td></tr>)}
      </tbody></table></div>}
    </section>
    {not_compared.length > 0 && <section className="evidence"><h2>What this cannot show</h2><ul>{not_compared.map(line => <li key={line}>{line}</li>)}</ul></section>}
    {all.length > 0 && <section className="evidence"><h2>Every case</h2><div className="table-region"><table className="data-table dry-run-cases"><thead><tr><th scope="col">Problem</th><th scope="col">{source}</th><th scope="col">Spool</th><th scope="col">Did better</th></tr></thead><tbody>
      {all.map(row => <tr key={row.number} id={`case-${row.number}`}>
        <th scope="row"><strong>{row.title}</strong><span>{date(Date.parse(row.at))}</span>{row.ref && <span>{row.link ? <a className="inline-link" href={row.link} target="_blank" rel="noreferrer">{row.ref}</a> : row.ref}</span>}</th>
        <td data-label={source}>{row.old}</td>
        <td data-label="Spool">{row.new}{row.alerts?.map(alert => <span key={alert.at + alert.why}>{date(Date.parse(alert.at))}, {alert.why}: {alert.to.join(', ')}</span>)}{row.note && <span>{row.note}</span>}</td>
        <td data-label="Did better">{better(row.better)}</td>
      </tr>)}
    </tbody></table></div></section>}
  </>;
}
