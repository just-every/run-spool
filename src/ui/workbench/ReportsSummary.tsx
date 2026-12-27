import { memo, useMemo } from 'react';
import { reportExportBounds } from '../../domain/reports/export';
import type { reportHistory } from '../../domain/reports/history';
import type { DurationExclusion, ReportBucket, ReportInput } from '../../domain/reports/types';
import { evidenceText, plural } from './readable';
import { SessionRates } from './SessionRates';
import { reportsDuration } from './ReportsWindow';
import { date } from './dates';

type History = ReturnType<typeof reportHistory>;
type HistoryReport = History & { window: ReportInput; buckets: ReportBucket[]; volume: { events: number } };
const count = (value: number | null | undefined) => value == null ? 'Unavailable' : value.toLocaleString();
const issues = (value: number) => `${count(value)} ${plural(value, 'issue')}`;
const metrics = [['acknowledge', 'Acknowledgement'], ['repair', 'Recorded resolution']] as const;

// A refused download would otherwise replace the report with the error response.
// The export still checks fresh results, including the encoded file size.
export function ReportDownloads({ report, request }: { report: { window: ReportInput }; request: string }) {
  const { rows, limit, complete } = useMemo(() => reportExportBounds(report), [report]);
  if (!complete) return <p role="status" className="callout">
    This report needs {count(rows)} export rows. CSV and JSON each allow {count(limit)}.
    Choose fewer projects or a shorter window and run the report again.
  </p>;
  return <>
    <div className="button-row">
      <a className="text-button" href={`/api/reports?${request}&format=csv&download=1`}>Export report CSV</a>
      <a className="text-button" href={`/api/reports?${request}&format=json&download=1`}>Export report JSON</a>
    </div>
    <p className="muted">{count(rows)} of {count(limit)} export rows · 8 MiB per file.
      Exports use this window, time zone and project scope. Excluded history, retention, sampling and capture loss travel with the report.</p>
  </>;
}

// Local wall times can repeat. Keep the offset and the precision of each
// instant, reusing the formatters even for long lists of excluded cycles.
function reportTimes(timeZone: string) {
  const options: Intl.DateTimeFormatOptions = {
    timeZone, timeZoneName: timeZone === 'UTC' ? 'short' : 'shortOffset',
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  };
  const minute = new Intl.DateTimeFormat('en-US', options);
  const second = new Intl.DateTimeFormat('en-US', { ...options, second: '2-digit' });
  const precise = new Intl.DateTimeFormat('en-US', { ...options, second: '2-digit', fractionalSecondDigits: 3 });
  return (at: number) => {
    const format = at % 1000 ? precise : at % 60000 ? second : minute;
    return <time dateTime={new Date(at).toISOString()}>{format.format(at)}</time>;
  };
}

function Backlog({ backlog }: Pick<History, 'backlog'>) {
  const states = [
    ['open', 'Open'], ['acknowledged', 'Acknowledged'], ['resolved', 'Resolved'], ['suppressed', 'Suppressed'],
    ['total', 'Total with known history'], ['excluded', 'Excluded from total'],
  ] as const;
  return <>
    <h3>Backlog through the window</h3>
    <p>{backlog.method}</p>
    <div className="table-region"><table className="data-table reports-table">
      <thead><tr><th scope="col">Status</th><th scope="col">Window start</th><th scope="col">Window end</th></tr></thead>
      <tbody>{states.map(([state, label]) => <tr key={state}>
        <th scope="row">{label}</th>
        <td data-label="Window start">{count(backlog.start[state])}</td>
        <td data-label="Window end">{count(backlog.end[state])}</td>
      </tr>)}</tbody>
    </table></div>
  </>;
}

function Exclusions({ rows, time }: { rows: DurationExclusion[]; time: ReturnType<typeof reportTimes> }) {
  const projects = new Map<string, DurationExclusion[]>();
  for (const row of rows) {
    const list = projects.get(row.project) ?? [];
    list.push(row);
    projects.set(row.project, list);
  }
  return <>{Array.from(projects, ([project, entries]) => (
    <details key={project}>
      <summary>{project} · {entries[0].cycle
        ? `${count(entries.length)} ${plural(entries.length, 'cycle')} across ${issues(new Set(entries.map(row => row.issue)).size)}`
        : issues(entries.length)}</summary>
      <ul className="reports-breakdown">{entries.map(({ issue, reason, cycle }) =>
        <li key={JSON.stringify([issue, cycle?.started])}>
          {issue}{cycle && <> · {cycle.kind === 'new' ? 'New issue' : 'Regression'} on {time(cycle.started)}</>} — {reason}
        </li>)}</ul>
    </details>
  ))}</>;
}

function Durations({ report, time }: { report: HistoryReport; time: ReturnType<typeof reportTimes> }) {
  const { backlog, durations, review } = report;
  const unavailable = backlog.excludedIssues;
  return <>
    <h3>Time to acknowledge and resolve</h3>
    {durations.cycleCount === 0 ? <p>No new issue or regression with a known history started in this window. Durations are unavailable. Changes to older issues still count in the daily table.</p> :
    <p><strong>{count(durations.cycleCount)} {plural(durations.cycleCount, 'cycle')} across {issues(durations.cycleIssueCount)}</strong> started in the window
      {' '}({count(backlog.newIssues)} new {plural(backlog.newIssues, 'issue')} and {count(backlog.regressions)} {plural(backlog.regressions, 'regression')}).
      {' '}Only timed cycles contribute to the median and 90th percentile. One issue can have both timed and excluded cycles.</p>}
    {unavailable.length > 0 && <p>Missing or inconsistent history leaves {issues(unavailable.length)} outside these figures. The number of cycles for that work is unknown.</p>}
    <div className="table-region"><table className="data-table reports-table">
      <thead><tr><th scope="col">Time to</th><th scope="col">Timed cycles</th><th scope="col">Excluded cycles</th><th scope="col">Median</th><th scope="col">90th percentile</th></tr></thead>
      <tbody>{metrics.map(([key, label]) => {
        const metric = durations[key];
        return <tr key={key}>
          <th scope="row">{label}</th>
          <td data-label="Timed cycles">{count(metric.count)}{durations.cycleCount > 0 && ` of ${count(durations.cycleCount)}`}<div className="muted">{issues(metric.includedIssueCount)}</div></td>
          <td data-label="Excluded cycles">{count(metric.incompleteCycleCount)}<div className="muted">{issues(metric.incompleteIssueCount)}</div></td>
          <td data-label="Median">{reportsDuration(metric.medianMs)}</td>
          <td data-label="90th percentile">{reportsDuration(metric.p90Ms)}</td>
        </tr>;
      })}</tbody>
    </table></div>
    <p>{durations.method}</p>
    {review.reviewed > 0 && <p>{count(review.reviewed)} retained {plural(review.reviewed, 'review')} in this window. Earlier reviews may have been overwritten.</p>}
    <details className="reports-note"><summary>Duration and backlog exclusions</summary>
      <h4>Unavailable history ({count(unavailable.length)})</h4>
      <Exclusions rows={unavailable} time={time} />
      {metrics.map(([key, label]) => {
        const { incompleteCycleCount, excludedIssues } = durations[key];
        return <div key={key}>
          <h4>{label} missing ({count(incompleteCycleCount)})</h4>
          <Exclusions rows={excludedIssues.filter(row => row.cycle)} time={time} />
        </div>;
      })}
    </details>
  </>;
}

function Change({ label, total, distinct, timed }: { label: string; total: number; distinct: number; timed?: number }) {
  return <td data-label={label}>{count(total)}
    {total > 0 && <div className="muted">{issues(distinct)}{timed != null && ` · ${count(timed)} timed`}</div>}
  </td>;
}

function DailyChanges({ report }: { report: HistoryReport }) {
  const { backlog, buckets, durations, window } = report;
  // A complete local day can be shorter or longer than 24 hours. Only mark
  // a date partial when the same date continues outside the instant window.
  const day = (at: number) => date(at, window.timeZone, 'day');
  const partialStart = day(window.from - 1) === day(window.from);
  const partialEnd = day(window.to - 1) === day(window.to);
  return <>
    <h3>Daily volume and issue changes</h3>
    <p>Changes count on the day they happened in {window.timeZone}, including work on older issues. “Timed” counts the changes used for the durations above. The same issue can appear on several days.</p>
    <div className="table-region"><table className="data-table reports-table reports-daily">
      <thead><tr><th scope="col">Day</th><th scope="col">Events</th><th scope="col">New issues</th><th scope="col">Regressions</th><th scope="col">Acknowledgements</th><th scope="col">Resolutions</th></tr></thead>
      <tbody>{buckets.map(row => <tr key={row.from}>
        <th scope="row">{day(row.from)}<div className="muted">
          {((row.from === window.from && partialStart) || (row.to === window.to && partialEnd)) && 'Partial day · '}
          {reportsDuration(row.to - row.from)} covered
        </div></th>
        <td data-label="Events">{count(row.events)}</td>
        <td data-label="New issues">{count(row.newIssues)}</td>
        <Change label="Regressions" total={row.regressions} distinct={row.regressedIssues} />
        <Change label="Acknowledgements" total={row.acknowledgements} distinct={row.acknowledgedIssues} timed={row.acknowledgeSamples} />
        <Change label="Resolutions" total={row.resolutions} distinct={row.resolvedIssues} timed={row.repairSamples} />
      </tr>)}</tbody>
      <tfoot><tr>
        <th scope="row">Whole window</th>
        <td data-label="Events">{count(report.volume.events)}</td>
        <td data-label="New issues">{count(backlog.newIssues)}</td>
        <Change label="Regressions" total={backlog.regressions} distinct={backlog.regressedIssues} />
        <Change label="Acknowledgements" total={backlog.acknowledgements} distinct={backlog.acknowledgedIssues} timed={durations.acknowledge.count} />
        <Change label="Resolutions" total={backlog.resolutions} distinct={backlog.resolvedIssues} timed={durations.repair.count} />
      </tr></tfoot>
    </table></div>
  </>;
}

// Editing filters leaves the displayed report intact until a new result arrives.
// Avoid reformatting thousands of exclusion times on each keystroke.
export const ReportsSummary = memo(function ReportsSummary({ report }: { report: any }) {
  const { backlog, volume, window } = report;
  const time = reportTimes(window.timeZone);
  return <div className="reports" aria-label="Report results">
    <p className="reports-note">{window.timeZone} · {time(window.from)} to {time(window.to)} (end excluded).</p>
    <p className="reports-note muted">In CSV, look beside <code>field</code> and <code>value</code> on
      {' '}<code>label</code> rows for daily figures, <code>method</code> rows for window totals and <code>count</code> rows for timing coverage.
      Exclusion <code>reason</code> rows show the cycle kind and start in Unix milliseconds when known.</p>
    <dl className="reports-metrics">
      <div><dt>Events received</dt><dd>{count(volume.events)}<small>{count(volume.issues)} distinct {plural(volume.issues, 'issue')}<br />{volume.ratePerHour.toFixed(2)} events per hour</small></dd></div>
      <div><dt>Affected users</dt><dd>{count(report.users.affectedUsers)}<small>{count(report.users.unattributedEvents)} unattributed {plural(report.users.unattributedEvents, 'event')}</small></dd></div>
      <div><dt>New issues</dt><dd>{count(backlog.newIssues)}</dd></div>
      <div><dt>Regressed issues</dt><dd>{count(backlog.regressedIssues)}<small>{count(backlog.regressions)} {plural(backlog.regressions, 'regression')}</small></dd></div>
      <div><dt>Resolved issues</dt><dd>{count(backlog.resolvedIssues)}<small>{count(backlog.resolutions)} {plural(backlog.resolutions, 'resolution')}</small></dd></div>
      <div><dt>Observed sessions</dt><dd>{count(volume.sessions)}</dd></div>
      <div><dt>Unowned issues</dt><dd>{count(report.ownership.unowned)}</dd></div>
      <div><dt>Events with no release</dt><dd>{count(volume.noReleaseEvents)}</dd></div>
    </dl>
    <Backlog backlog={backlog} />
    <Durations report={report} time={time} />
    <DailyChanges report={report} />
    <h3>Team ownership</h3><p>{report.ownership.method}</p>{report.ownership.rows.map((row: any) => <div className="reports-summary" key={row.project}><div><strong>{row.project} · {row.team || 'No team assigned'}</strong><p>{row.issues} {plural(row.issues, 'issue')} · {row.owned} owned · {row.unowned} unowned</p>{row.labels.length > 0 && <p>{row.labels.map((label: any) => `${label.label}: ${label.issues}`).join(' · ')}</p>}</div></div>)}
    <h3>Named release errors</h3><p>Events without a release are counted separately above.</p>{report.releaseStability.errorRows.length ? <ul className="reports-breakdown">{report.releaseStability.errorRows.map((row: any) => <li key={`${row.project}:${row.release}`}>{row.project} · {row.release}: {row.events} {plural(row.events, 'event')}</li>)}</ul> : <p>No named-release events in this window.</p>}<h3>Users and observed session health</h3><p>{evidenceText(report.users.definition)}</p><p>{evidenceText(report.releaseStability.method)}</p><p>{report.releaseStability.noReleaseEvents} event{report.releaseStability.noReleaseEvents === 1 ? ' has' : 's have'} no release. “No release” remains a separate bucket.</p>{report.releaseStability.rows.length ? <SessionRates rows={report.releaseStability.rows.map((row: any) => ({ ...row, release: `${row.project} · ${row.release || 'No release'}` }))} /> : <p>No observed release sessions in this window. Session rates are unavailable.</p>}
    <details className="reports-note"><summary>Sampling, retention and coverage</summary><p>{typeof report.metadata.sampling === 'string' ? report.metadata.sampling : JSON.stringify(report.metadata.sampling)}</p>{report.metadata.coverage.map((line: string, index: number) => <p key={index}>{evidenceText(line)}</p>)}<h4>Capture losses</h4><ul className="reports-breakdown">{Object.entries(report.metadata.dropped).map(([key, value]) => <li key={key}>{key}: {String(value)}</li>)}</ul><h4>Project identity coverage</h4>{report.users.projects.map((row: any) => <p key={row.project}>{row.project}: {count(row.affectedUsers)} affected {plural(row.affectedUsers, 'user')} · {count(row.unattributed)} unattributed {plural(row.unattributed, 'event')} · {row.reason}</p>)}<h4>Outcome counter window</h4><p>{report.metadata.outcomeWindow.definition}</p><h4>Retention and loss records</h4><pre>{JSON.stringify({ retention: report.metadata.retention, outcomes: report.metadata.outcomes }, null, 2)}</pre><h4>Session denominators</h4>{report.releaseStability.projects.map((row: any, index: number) => <div key={index}><p>{row.project} · {evidenceText(row.coverage)}</p><pre>{JSON.stringify(row.denominators, null, 2)}</pre></div>)}</details>
  </div>;
});
