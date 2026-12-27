import { historySummary, type HistoryReport } from './history-summary';

// Flatten calculated report facts rather than exporting captured payloads or
// identity values. CSV repeats the explicit window, coverage and omissions.
function flatten(value: any, path = '', rows: { field: string; value: unknown }[] = []) {
 if (value === null || typeof value !== 'object') rows.push({ field: path, value });
 else for (const [key, child] of Object.entries(value)) flatten(child, path ? `${path}.${key}` : key, rows);
 return rows;
}
const cell = (value: unknown) => {
 const text = String(value ?? '');
 return '"' + (/^[\s\p{Cc}]*[=+\-@]/u.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
};
export function reportExport(report: any, format: string) {
 const limit = 10000, data = { ...report, bounds: { limit, rows: 0, complete: true, window: report.window } };
 const rows = flatten(data);
 if (rows.length > limit) return Response.json({ error: 'report_export_limit', matched: rows.length, limit, window: report.window, action: 'Choose a narrower project scope or window.' }, { status: 413 });
 data.bounds.rows = rows.length;
 const body = format === 'csv' ? ['field,value', ...flatten(data).map(r => `${cell(r.field)},${cell(r.value)}`)].join('\r\n') : JSON.stringify(data);
 return new Response(body, { headers: { 'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json', 'Content-Disposition': `attachment; filename="spool-report.${format}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

type ReportDownload = { bounds: { complete: boolean; rows: number; limit: number } } & (
  | (HistoryReport & { omission: { projects: number } })
  | { kind: 'report'; omittedProjects: number; widgets: { name: string; data: HistoryReport }[] }
);

const columns = [
  'widget', 'projects', 'omitted_projects', 'time_zone', 'from_utc', 'to_utc', 'record', 'day',
  'events', 'new_issues', 'regressions', 'cycles_started', 'resolutions',
  'issues_with_events', 'regressed_issues', 'resolved_issues',
  'measure', 'count', 'missing_cycles', 'median_ms', 'p90_ms', 'project', 'issue', 'reason',
] as const;
type HistoryRow = Partial<Record<typeof columns[number], string | number | null>>;

export class HistoryExportError extends Error {}

/** A separate worksheet made from a complete ordinary download. Keep each
 * saved window separate, even when several widgets cover the same project. */
export function historyCsv(download: ReportDownload) {
  const { bounds } = download;
  if (!bounds?.complete || bounds.rows > bounds.limit) throw new HistoryExportError('The report is incomplete. Narrow the window or project scope.');
  const lines = [columns.join(',')];
  const omitted = 'widgets' in download ? download.omittedProjects : download.omission.projects;
  const reports = 'widgets' in download ? download.widgets : [{ name: '', data: download }];
  for (const [index, { name, data }] of reports.entries()) {
    const { window, scope, buckets, backlog, volume } = data;
    const { totals, cycles, acknowledgement, resolution } = historySummary(data);
    const common = {
      widget: name && `${index + 1}. ${name}`, projects: scope.projects.join(', '), omitted_projects: omitted,
      time_zone: window.timeZone, from_utc: new Date(window.from).toISOString(), to_utc: new Date(window.to).toISOString(),
    };
    function add(record: string, values: HistoryRow) {
      if (lines.length - 1 >= bounds.limit) throw new HistoryExportError(`History exceeds ${bounds.limit.toLocaleString()} rows. Narrow the window or project scope.`);
      const row: HistoryRow = { ...common, record, ...values };
      lines.push(columns.map(key => cell(row[key])).join(','));
    }
    add('window', {
      events: totals.events, new_issues: totals.newIssues, regressions: totals.regressions, cycles_started: cycles,
      resolutions: totals.resolutions, issues_with_events: volume.issues, regressed_issues: backlog.regressedIssues, resolved_issues: backlog.resolvedIssues,
    });
    for (const day of buckets) add('day', {
      day: day.label, from_utc: new Date(day.from).toISOString(), to_utc: new Date(day.to).toISOString(),
      events: day.events, new_issues: day.newIssues, regressions: day.regressions,
      cycles_started: day.newIssues + day.regressions, resolutions: day.resolutions,
    });
    for (const [measure, sample] of [['acknowledgement', acknowledgement], ['recorded_resolution', resolution]] as const) {
      add('timing', { measure, cycles_started: cycles, count: sample.count, missing_cycles: sample.missing, median_ms: sample.medianMs, p90_ms: sample.p90Ms });
      for (const { reason, entries } of sample.reasons) for (const { project, issue, count } of entries) {
        add('missing_time', { measure, project, issue, reason, missing_cycles: count });
      }
    }
    for (const boundary of ['start', 'end'] as const) {
      for (const [measure, count] of Object.entries(backlog[boundary])) add(`backlog_${boundary}`, { measure, count });
    }
    for (const { project, issue, reason } of backlog.excludedIssues) add('history_unavailable', { project, issue, reason });
  }
  const csv = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  if (csv.size > 8 * 1024 * 1024) throw new HistoryExportError('History exceeds 8 MiB. Narrow the window or project scope.');
  return csv;
}
