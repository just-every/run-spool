import branding from '../../branding.json';
import { intakeSummary, type IntakeReport } from '../../domain/reports/intake';
import { receiptLabel } from './CaptureReceipts';
import { evidenceText, plural } from './readable';
import { SessionRates } from './SessionRates';
import { ReportsHistory } from './ReportsHistory';
import { date } from './dates';

const count = (value: number | null | undefined) => value == null ? <span className="reports-unavailable">Unavailable</span> : value.toLocaleString();

const intakeHeadings = {
  repeats: 'Accepted errors on existing issues',
  mixed: `${branding.name} accepted repeats and refused other errors`,
  refused: `${branding.name} refused intake and accepted no errors`,
  retries: 'Duplicate retries without new occurrences',
  silent: 'No error receipts in this window',
  unknown: 'Error intake unknown',
};

function ReportIntake({ report }: { report: IntakeReport }) {
  const summary = intakeSummary(report);
  if (!summary) return null;
  const { status, gap, accepted, refusals, retries, intake } = summary;
  const { timeZone, from } = report.window;
  const { filtered, clientDiscardedErrors, nativeClientDropped } = report.metadata.dropped;
  const counters = [
    accepted && `${accepted.toLocaleString()} accepted`,
    ...refusals.map(row => `${row.count.toLocaleString()} refused (${receiptLabel(row.reason)})`),
    retries && `${retries.toLocaleString()} duplicate ${plural(retries, 'retry', 'retries')}`,
    filtered && `${filtered.toLocaleString()} filtered`,
    clientDiscardedErrors && `${clientDiscardedErrors.toLocaleString()} discarded by SDKs`,
    nativeClientDropped && `${nativeClientDropped.toLocaleString()} dropped by clients`,
  ].filter(Boolean);
  return <div className="callout reports-intake" role="region" aria-label="Error intake">
    <strong>{intakeHeadings[status]}</strong>
    {gap && <p>{gap}</p>}
    {counters.length > 0 && <p>{counters.join(' · ')}</p>}
    {intake?.lastReceived != null && <p>Last retained error receipt{intake.lastReceived < from ? ' before this window' : ''} · {date(intake.lastReceived, timeZone, 'second')}</p>}
    {intake?.lastRefusedMinute != null && <p>Last refusal minute · {date(intake.lastRefusedMinute, timeZone)}</p>}
    <p className="muted">Zero new issues cannot confirm app health. Errors can be lost before they reach {branding.name}.</p>
  </div>;
}

export function ReportsSummary({ report }: { report: any }) {
  return <div className="reports" aria-label="Report results">
    <p className="reports-note">{date(report.window.from, report.window.timeZone)} – {date(report.window.to, report.window.timeZone)} (end excluded) · {report.scope.projects.join(', ')}</p>
    <dl className="reports-metrics">
      <div><dt>Events received</dt><dd>{count(report.volume.events)}<small>{report.volume.ratePerHour.toFixed(2)} per hour · {count(report.volume.issues)} distinct {plural(report.volume.issues, 'issue')}</small></dd></div>
      <div><dt>Affected users</dt><dd>{count(report.users.affectedUsers)}<small>{count(report.users.unattributedEvents)} unattributed {plural(report.users.unattributedEvents, 'event')}</small></dd></div>
      <div><dt>Observed sessions</dt><dd>{count(report.volume.sessions)}</dd></div>
      <div><dt>Events with no release</dt><dd>{count(report.volume.noReleaseEvents)}</dd></div>
      <div><dt>New issues</dt><dd>{count(report.backlog.newIssues)}<small>First cycles</small></dd></div>
      <div><dt>Distinct regressed issues</dt><dd>{count(report.backlog.regressedIssues)}<small>{count(report.backlog.regressions)} {plural(report.backlog.regressions, 'regression')}</small></dd></div>
      <div><dt>Distinct resolved issues</dt><dd>{count(report.backlog.resolvedIssues)}<small>{count(report.backlog.resolutions)} recorded {plural(report.backlog.resolutions, 'resolution')}</small></dd></div>
      <div><dt>Unowned issues</dt><dd>{count(report.ownership.unowned)}<small>All states</small></dd></div>
    </dl>
    <ReportIntake report={report} />
    <ReportsHistory report={report} />
    <h3>Team ownership</h3><p>{report.ownership.method}</p>{report.ownership.rows.map((row: any) => <div className="reports-summary" key={row.project}><div><strong>{row.project} · {row.team || 'No team assigned'}</strong><p>{row.issues} {plural(row.issues, 'issue')} · {row.owned} owned · {row.unowned} unowned</p>{row.labels.length > 0 && <p>{row.labels.map((label: any) => `${label.label}: ${label.issues}`).join(' · ')}</p>}</div></div>)}
    <h3>Named release errors</h3><p>Events without a release are counted separately above.</p>{report.releaseStability.errorRows.length ? <ul className="reports-breakdown">{report.releaseStability.errorRows.map((row: any) => <li key={`${row.project}:${row.release}`}>{row.project} · {row.release}: {row.events} {plural(row.events, 'event')}</li>)}</ul> : <p>No named-release events in this window.</p>}<h3>Users and observed session health</h3><p>{evidenceText(report.users.definition)}</p><p>{evidenceText(report.releaseStability.method)}</p><p>{report.releaseStability.noReleaseEvents} event{report.releaseStability.noReleaseEvents === 1 ? ' has' : 's have'} no release. “No release” remains a separate bucket.</p>{report.releaseStability.rows.length ? <SessionRates rows={report.releaseStability.rows.map((row: any) => ({ ...row, release: `${row.project} · ${row.release || 'No release'}` }))} /> : <p>No observed release sessions in this window. Session rates are unavailable.</p>}
    <details className="reports-note"><summary>Sampling, retention and coverage</summary><p>{typeof report.metadata.sampling === 'string' ? report.metadata.sampling : JSON.stringify(report.metadata.sampling)}</p>{report.metadata.coverage.map((line: string, index: number) => <p key={index}>{evidenceText(line)}</p>)}<h4>Capture losses</h4><ul className="reports-breakdown">{Object.entries(report.metadata.dropped).map(([key, value]) => <li key={key}>{key}: {String(value)}</li>)}</ul><h4>Project identity coverage</h4>{report.users.projects.map((row: any) => <p key={row.project}>{row.project}: {count(row.affectedUsers)} affected {plural(row.affectedUsers, 'user')} · {count(row.unattributed)} unattributed {plural(row.unattributed, 'event')} · {row.reason}</p>)}<h4>Outcome counter window</h4><p>{report.metadata.outcomeWindow.definition}</p><h4>Retention and loss records</h4><pre>{JSON.stringify({ retention: report.metadata.retention, outcomes: report.metadata.outcomes }, null, 2)}</pre><h4>Session denominators</h4>{report.releaseStability.projects.map((row: any, index: number) => <div key={index}><p>{row.project} · {evidenceText(row.coverage)}</p><pre>{JSON.stringify(row.denominators, null, 2)}</pre></div>)}</details>
  </div>;
}
