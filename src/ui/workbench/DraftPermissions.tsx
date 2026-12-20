import { useEffect, useState } from 'react';
import { date, type Request } from './shared';

export function DraftPermissions({ project, request }: { project: string; request: Request }) {
 const root = `/api/projects/${encodeURIComponent(project)}/fixes/delegations`;
 const [rows, setRows] = useState<any[] | null>(null);
 const [problem, setProblem] = useState(''), [notice,setNotice] = useState(''), [busy,setBusy] = useState(false);
 async function load(id?: string) {
  setBusy(true); setProblem(''); setNotice('');
  try {
   if (id) {
    await request(`${root}/${encodeURIComponent(id)}/withdraw`, 'POST', {});
    setNotice('Permission withdrawn. Check the issue and Needs attention for work already sent.');
   }
   setRows((await request(root)).delegations);
  } catch (error) { setProblem((error as Error).message); }
  finally { setBusy(false); }
 }
 useEffect(() => { void load(); }, [root]);
 return <section className="evidence execution" aria-labelledby="draft-permissions">
  <h2 id="draft-permissions">Agent draft permissions</h2>
  <p>To allow recurring drafts, review an agent proposal under Reproduce and fix on an issue. Withdrawal stops future use across this project, including held requests. It leaves exact approvals, provider work and receipts in place.</p>
  {problem && <p role="alert">{problem}</p>}
  {notice && <p role="status">{notice}</p>}
  {rows?.length === 0 && <p>No standing draft permissions for this project.</p>}
  {rows?.map(row => <article className="fix" key={row.id}>
   <h3>{row.repository} → <code>{row.base}</code></h3>
   <p>{row.label} · Agent {row.agent} · Sponsor {row.sponsor} · Client {row.client} · Business {row.business} · Consent {row.consent}</p>
   <p>GitHub App {row.connection.appId} · Installation {row.connection.installationId} · {row.connection.api}</p>
   <p>Allowed by {row.name} on {date(row.created)} until withdrawn. Current company policy and access still apply.</p>
   {!row.connectionMatches && <p className="callout">The configured connection differs. Withdraw this permission to keep it off if the original connection returns.</p>}
   <button className="text-button" disabled={busy} onClick={() => void load(row.id)}>Withdraw draft permission</button>
  </article>)}
  <button className="text-button" disabled={busy} onClick={() => void load()}>Refresh permissions</button>
 </section>;
}
