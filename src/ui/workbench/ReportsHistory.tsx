import { historySummary, type HistoryReport } from '../../domain/reports/history-summary';
import { date } from './dates';
import { plural } from './readable';
import { reportsDuration } from './ReportsWindow';

type History = ReturnType<typeof historySummary>;
const states = ['open', 'acknowledged', 'resolved', 'suppressed', 'total', 'excluded'] as const;
const labels = { open: 'Open', acknowledged: 'Acknowledged', resolved: 'Resolved', suppressed: 'Suppressed', total: 'Known state', excluded: 'History unavailable' };

function Reasons({ groups, unit }: { groups: History['unavailable']; unit: 'issue' | 'cycle' }) {
  return groups.map(({ reason, count, entries }) => <details key={reason} className="reports-note">
    <summary>{count.toLocaleString()} {plural(count, unit)} · {reason}</summary>
    <ul className="reports-breakdown">
      {entries.map(({ project, issue, count }) => <li key={JSON.stringify([project, issue])}>
        {project} · {issue}{count > 1 && ` · ${count.toLocaleString()} cycles`}
      </li>)}
    </ul>
  </details>);
}

function Changes({ row }: { row: History['totals'] }) {
  return <>
    <td data-label="Events">{row.events.toLocaleString()}</td>
    <td data-label="New issues">{row.newIssues.toLocaleString()}</td>
    <td data-label="Regressions">{row.regressions.toLocaleString()}</td>
    <td data-label="Cycles started">{(row.newIssues + row.regressions).toLocaleString()}</td>
    <td data-label="Resolutions">{row.resolutions.toLocaleString()}</td>
  </>;
}

export function ReportsHistory({ report }: { report: HistoryReport }) {
  const { window, backlog, buckets, review } = report;
  const { cycles, acknowledgement, resolution, unavailable, totals } = historySummary(report);
  return <>
    <p>Each project counts an issue once per category. One issue can be new, regress and resolve in the same window.</p>
    <h3>Response times for the whole window</h3>
    <p><strong>{cycles.toLocaleString()} known {plural(cycles, 'cycle')} started</strong> in this window.
      Each new issue starts a cycle. Each regression starts another, even on the same issue.
      We time the first explicit acknowledgement and the first recorded resolution before the next regression or the window end.</p>
    {unavailable.length > 0 && <div className="callout">
      <strong>{backlog.excludedIssues.length.toLocaleString()} {plural(backlog.excludedIssues.length, 'issue')} with uncertain history</strong>
      <p>We exclude uncertain histories from backlog changes and timings because the cycle count is unknown. Retained events still count.</p>
      <Reasons groups={unavailable} unit="issue" />
    </div>}
    <div className="table-region"><table className="data-table reports-table">
      <thead><tr><th scope="col">Time to</th><th scope="col">Median</th><th scope="col">90th percentile</th><th scope="col">Cycles measured</th><th scope="col">Missing times</th></tr></thead>
      <tbody>{([['Acknowledgement', acknowledgement], ['Recorded resolution', resolution]] as const).map(([label, sample]) =>
        <tr key={label}>
          <th scope="row">{label}</th>
          <td data-label="Median">{reportsDuration(sample.medianMs)}</td>
          <td data-label="90th percentile">{reportsDuration(sample.p90Ms)}</td>
          <td data-label="Cycles measured">{cycles ? `${sample.count.toLocaleString()} of ${cycles.toLocaleString()}` : 'No cycles'}</td>
          <td data-label="Missing times">{sample.missing.toLocaleString()}</td>
        </tr>)}</tbody>
    </table></div>
    <p>Only measured cycles contribute to the median and percentile. A recorded resolution does not confirm a successful fix.
      A cycle that started before the window can close here without contributing a timing sample.</p>
    <p>Review alone does not count as acknowledgement. This window includes {review.reviewed.toLocaleString()} retained {plural(review.reviewed, 'review')}.</p>
    <Reasons groups={acknowledgement.reasons} unit="cycle" />
    <Reasons groups={resolution.reasons} unit="cycle" />
    <details className="reports-note"><summary>How timing samples are measured</summary><p>{report.durations.method}</p><p>{review.method}</p></details>

    <h3>Backlog through the window</h3>
    <p>These snapshots include issues that stayed open or resolved without any activity. Each column shows the state just before that boundary.</p>
    <div className="table-region"><table className="data-table reports-table">
      <thead><tr><th scope="col">Status</th><th scope="col">Window start</th><th scope="col">Window end</th></tr></thead>
      <tbody>{states.map(state => <tr key={state}>
        <th scope="row">{labels[state]}</th>
        <td data-label="Window start">{backlog.start[state].toLocaleString()}</td>
        <td data-label="Window end">{backlog.end[state].toLocaleString()}</td>
      </tr>)}</tbody>
    </table></div>
    <details className="reports-note"><summary>How backlog is reconstructed</summary><p>{backlog.method}</p></details>

    <h3>Daily activity in {window.timeZone}</h3>
    <p>Regressions and resolutions count each change. The same issue can change several times.
      Each day covers only the part inside this window. Clock changes can shorten or lengthen a day.</p>
    <div className="table-region"><table className="data-table reports-table">
      <thead><tr><th scope="col">Day</th><th scope="col">Events</th><th scope="col">New issues</th><th scope="col">Regressions</th><th scope="col">Cycles started</th><th scope="col">Resolutions</th></tr></thead>
      <tbody>{buckets.map(row => <tr key={row.from}>
        <th scope="row">{date(row.from, window.timeZone, 'day')} <small>{reportsDuration(row.to - row.from)}</small></th>
        <Changes row={row} />
      </tr>)}</tbody>
      <tfoot><tr><th scope="row">Window total</th><Changes row={totals} /></tr></tfoot>
    </table></div>
  </>;
}
