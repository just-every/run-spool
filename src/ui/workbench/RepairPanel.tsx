import branding from '../../branding.json';
import { useEffect, useState, type FormEvent } from 'react';
import { Details } from './Details';
import { EventTime } from './EventTime';
import { hrefFor } from './location';
import { buildLabel, releaseLabel } from './releaseLabels';
import { date, Field, type Request, type Run } from './shared';
import './RepairPanel.css';

const verdicts: Record<string, string> = { recurred: 'Recurred', inconclusive: 'Inconclusive', no_recurrence_after_exercise: 'No recurrence after the flow was exercised' };
const snapshotStates: Record<string, string> = {
  retained: 'Original occurrence retained',
  removed_by_retention: 'Original occurrence missing',
  legacy_unverified: 'Original occurrence unverified. This repair saved only the event ID, which can be reused.',
};
const outcomes: Record<string, string> = { passed: 'Passed', failed: 'Failed', not_run: 'Not run' };
const base = (project: string) => `/api/projects/${encodeURIComponent(project)}/repairs`;
type Props = { initial?: Promise<any[]>; project: string; issue: any; busy: boolean; request: Request; run: Run; refresh: () => void };

/** Owner-recorded repairs and their computed recovery verdict. Spool never opens a recorded link. */
export function RepairPanel({ project, issue, busy, request, run, refresh, initial }: Props) {
  const [repairs, setRepairs] = useState<any[] | null>(null), [releases, setReleases] = useState<any[]>([]), [failed, setFailed] = useState(false);
  const [link, setLink] = useState(''), [note, setNote] = useState('');
  const live = ['js-frame-v1','python-frame-v1','go-frame-v1','sentry-chain-v1'].includes(issue.algorithm);
  async function load(prepared?: Promise<any[]>) {
    try {
      const [list, registered] = await (prepared ?? Promise.all([request(`${base(project)}?issue=${encodeURIComponent(issue.id)}`), request(`/api/projects/${encodeURIComponent(project)}/releases`)]));
      setRepairs(list.repairs); setReleases(registered); setFailed(false);
    } catch { setFailed(true); }
  }
  // Each evidence refresh delivers a new issue object, so the verdict is recomputed with it.
  useEffect(() => { if (live) void load(initial); }, [project, issue, live, initial]);
  const write = (work: () => Promise<unknown>) => run(async () => { try { await work(); } finally { refresh(); } });
  function record(event: FormEvent) {
    event.preventDefault();
    void write(async () => { await request(base(project), 'POST', { issue: issue.id, link, note }); setLink(''); setNote(''); });
  }
  if (!live) return <section className="evidence repairs"><h2>Repairs</h2><p>Imported history cannot recur in live capture, so repairs are recorded on live issues only.</p></section>;
  return <section className="evidence repairs" aria-labelledby="repairs-title">
    <h2 id="repairs-title">Repairs</h2>
    {failed && <p role="alert">Repair history could not be loaded. <button className="text-button" onClick={() => void load()}>Retry</button></p>}
    {repairs && !repairs.length && <p>A repair is a change someone proposed for this issue: a link to its branch or pull request and a short note. You record each step yourself: approved, merged, deployed in a registered release, and that the affected flow was exercised. {branding.name} never opens the link, merges or deploys; it measures whether the failure came back from captured events.</p>}
    <form className="form-grid" onSubmit={record}>
      <Field label="Branch or pull request link (https)" type="url" required pattern="https://.*" maxLength={2048} value={link} onChange={event => setLink(event.target.value)} />
      <Field label="Note" maxLength={1000} value={note} onChange={event => setNote(event.target.value)} />
      <button className="primary-button" disabled={busy}>Record repair</button>
    </form>
    {repairs?.map(repair => <RepairRecord key={repair.id} {...{ project, repair, releases, busy, write, request }} />)}
  </section>;
}

function RepairEvents({ project, sample }: { project: string; sample: { count: number; events: any[] } }) {
  return <ul>{sample.events.map(event => <li key={event.occurrence}>
    {releaseLabel(event.release, 'Release ')} · {buildLabel(event.build, 'Build ')}<br/>
    <a href={`${hrefFor(project, 'issues', event.issue)}?${new URLSearchParams({ event: event.id, occurrence: event.occurrence })}`}><code>{event.id}</code></a><br/>
    Client time <EventTime value={event.reportedAt} precise/><br/>Received <EventTime value={event.received} precise/>
  </li>)}{sample.count > sample.events.length && <li>{sample.count - sample.events.length} more</li>}</ul>;
}

function RepairRecord({ project, repair, releases, busy, write, request }: { project: string; repair: any; releases: any[]; busy: boolean; write: (work: () => Promise<unknown>) => Promise<void>; request: Request }) {
  const [release, setRelease] = useState(''), [exercise, setExercise] = useState('');
  const [check, setCheck] = useState({ name: '', outcome: 'passed', note: '' });
  const path = `${base(project)}/${encodeURIComponent(repair.id)}`, facts = repair.facts, o = repair.observation;
  const fact = (name: string, extra = {}, done = () => {}) => write(async () => { await request(`${path}/facts`, 'POST', { fact: name, revision: repair.revision, ...extra }); done(); });
  const label = `repair-${repair.id}`;
  return <article className="repair" aria-labelledby={label}>
    <h3 id={label}><a href={repair.link} target="_blank" rel="noopener noreferrer">{repair.link}</a></h3>
    <p className="repair-meta">Recorded by {repair.recordedBy === 'owner' ? 'the owner' : repair.recordedBy} {date(repair.created)}. The link is shown as text you can open; {branding.name} never fetches it.</p>
    {repair.note && <p>{repair.note}</p>}
    {repair.historical && <p className="callout">Restored history is preserved here. It does not establish current repair proof in this installation; record a new repair for current verification.</p>}
    <div className={`callout verdict ${o.verdict}`}><strong>{repair.historical ? 'Historical verdict' : 'Verdict'}: {verdicts[o.verdict] ?? o.verdict}</strong>
      <ul>{o.reasons.map((reason: any) => <li key={reason.code}>{reason.reason}</li>)}</ul>
      {o.evidence.release && <p>Receipts since {o.evidence.release.name} was registered at <EventTime value={o.evidence.release.registered} precise/>.</p>}
      {!!o.evidence.recurrence.count && <><strong>Recurring events</strong><RepairEvents project={project} sample={o.evidence.recurrence}/></>}
      {o.evidence.timeConflicts && <><strong>Uncertain timing</strong><RepairEvents project={project} sample={o.evidence.timeConflicts}/></>}
      {!!o.evidence.olderReleaseEvents.count && <><p>Not counted: {o.evidence.olderReleaseEvents.count} event{o.evidence.olderReleaseEvents.count === 1 ? '' : 's'} from releases older than {o.evidence.release?.name}.</p><RepairEvents project={project} sample={o.evidence.olderReleaseEvents}/></>}
      <p>{o.limits}</p>
    </div>
    <dl className="repair-facts">
      <div><dt>Proposed</dt><dd>{date(facts.proposed)}</dd></div>
      <div><dt>Approved</dt><dd>{facts.approved ? date(facts.approved) : <button className="text-button" disabled={busy} onClick={() => void fact('approved')}>Mark approved</button>}</dd></div>
      <div><dt>Merged</dt><dd>{facts.merged ? date(facts.merged) : <button className="text-button" disabled={busy} onClick={() => void fact('merged')}>Mark merged</button>}</dd></div>
      <div><dt>Deployed</dt><dd>{facts.deployed ? <>{facts.deployed.release} (sequence {facts.deployed.sequence}), <EventTime value={facts.deployed.at} precise/></> : 'Not recorded'}</dd></div>
      <div><dt>Flow exercised</dt><dd>{facts.exercised ? <><EventTime value={facts.exercised.at} precise/> · {facts.exercised.note}</> : 'Not recorded'}</dd></div>
    </dl>
    <form className="form-grid" onSubmit={event => { event.preventDefault(); void fact('deployed', { release }); }}>
      <label className="form-field">Deployed in release<select required value={release} onChange={event => setRelease(event.target.value)}><option value="">Choose a registered release</option>{releases.map(row => <option key={row.name} value={row.name}>{row.name} (sequence {row.seq})</option>)}</select></label>
      <button className="text-button" disabled={busy}>{facts.deployed ? 'Change deployed release' : 'Mark deployed'}</button>
    </form>
    {facts.deployed && <form className="form-grid" onSubmit={event => { event.preventDefault(); void fact('exercised', { note: exercise }, () => setExercise('')); }}>
      <Field label={`How the flow was exercised in ${facts.deployed.release}`} required maxLength={1000} value={exercise} onChange={event => setExercise(event.target.value)} />
      <button className="text-button" disabled={busy}>Record flow exercised in this release</button>
    </form>}
    <h4>Checks</h4>
    {repair.checks.length ? <ul className="repair-checks">{repair.checks.map((row: any) => <li key={row.id}><strong>{row.name}</strong>: {outcomes[row.outcome]}{row.note ? `. ${row.note}` : ''}</li>)}</ul> : <p>No checks recorded.</p>}
    <form className="form-grid" onSubmit={event => { event.preventDefault(); void write(async () => { await request(`${path}/checks`, 'POST', { revision: repair.revision, ...check }); setCheck({ name: '', outcome: 'passed', note: '' }); }); }}>
      <Field label="Check name" required maxLength={80} value={check.name} onChange={event => setCheck({ ...check, name: event.target.value })} />
      <label className="form-field">Outcome<select value={check.outcome} onChange={event => setCheck({ ...check, outcome: event.target.value })}>{Object.entries(outcomes).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
      <Field label="Check note" maxLength={300} value={check.note} onChange={event => setCheck({ ...check, note: event.target.value })} />
      <button className="text-button" disabled={busy}>Add check</button>
    </form>
    <Details title="Evidence snapshot">
      <p>Issue revision {repair.snapshot.issueRevision}, release sequence {repair.snapshot.releaseSequence} when the repair was recorded.</p>
      <ul>{repair.snapshot.events.map((event: any) => <li key={event.id}><code>{event.id}</code> {snapshotStates[event.state]}</li>)}</ul>
    </Details>
  </article>;
}
