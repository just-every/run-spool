import { useEffect, useState } from 'react';
import { api } from './client';

type Row = { kind: string; id: string; name: string; state: string; reason: string | null; waiting: number; newcomers: number; needs_yes: boolean };
const line = (row: Row) => {
  const name = row.kind === 'followup' ? 'Overdue work' : row.name;
  if (row.state === 'held') return `“${name}” may not send. ${row.reason}.${row.waiting ? ` ${row.waiting === 1 ? 'One message waits' : `${row.waiting} messages wait`}.` : ''}`;
  if (row.newcomers) return `“${name}” leaves out ${row.newcomers === 1 ? 'one person who joined' : `${row.newcomers} people who joined`} after it was approved.`;
  return `“${name}” wants to send and waits. ${row.reason}.`;
};
/** On the first screen: rules an agent saved that want to send and may not. */
export function SendingNotice({ project, revision }: { project: string; revision: unknown }) {
  const [shown, setShown] = useState<{ project: string; rows: Row[]; failed?: boolean }>({ project, rows: [] });
  useEffect(() => {
    let current = true;
    api(`/api/projects/${encodeURIComponent(project)}/alerting/sending`)
      .then((answer: { rows: Row[] }) => current && setShown({ project, rows: answer.rows.filter(row => row.needs_yes) }))
      .catch(() => current && setShown({ project, rows: [], failed: true }));
    return () => { current = false; };
  }, [project, revision]);
  if (shown.project !== project) return null;
  if (shown.failed) return <p role="status" className="callout status-notice">Spool could not check whether alert rules may send. Reload to try again.</p>;
  if (!shown.rows.length) return null;
  return <section aria-label="Alert rules that wait" className="callout status-notice" data-sending-notice>
    {shown.rows.slice(0, 3).map(row => <p key={`${row.kind}:${row.id}`}>{line(row)}</p>)}
    {shown.rows.length > 3 && <p>{shown.rows.length - 3} more {shown.rows.length === 4 ? 'rule waits' : 'rules wait'}.</p>}
    <a href="/agents#sending">Open the Agents page</a>
  </section>;
}
