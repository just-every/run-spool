// A row still represents one original field/value pair. The extra measures for
// a day, summary, timing or exclusion are columns of that same record. Their
// names are relative to the field's parent in JSON. Keep all other fields as
// separate rows, including every project, issue and exclusion reason.
type ReportRow = { field: string; value: unknown; [column: string]: unknown };

const acknowledgements = ['acknowledgements', 'acknowledgedIssues'];
const daily = ['regressedIssues', ...acknowledgements, 'acknowledgeSamples', 'resolvedIssues', 'repairSamples'];
const cycles = ['cycleCount', 'cycleIssueCount'];
const coverage = ['includedIssueCount', 'incompleteCycleCount', 'incompleteIssueCount'];

// Use the same columns even in months with no unfinished cycles.
export const reportColumns = ['field', 'value', ...daily, ...cycles, ...coverage, 'cycle.kind', 'cycle.started'];

function columnsFor(path: string) {
 if (/^buckets\.\d+$/.test(path)) return { anchor: 'label', columns: daily };
 if (path === 'backlog') return { anchor: 'method', columns: acknowledgements };
 if (path === 'durations') return { anchor: 'method', columns: cycles };
 if (path === 'durations.acknowledge' || path === 'durations.repair') return { anchor: 'count', columns: coverage };
 if (/^durations\.(acknowledge|repair)\.excludedIssues\.\d+$/.test(path)) return { anchor: 'reason', columns: ['cycle'] };
}

// Counting and encoding follow one traversal. Counting alone does not build
// CSV rows, even for a report far beyond the download limit.
export function visitReportRows(report: unknown, emit?: (row: ReportRow) => void) {
 let count = 0;
 // A nested cycle supplies cycle.kind and cycle.started. Keep any other
 // detail in its own field/value row.
 function detail(value: unknown, path: string, name: string, row?: ReportRow) {
  if (value && typeof value === 'object') {
   for (const [key, child] of Object.entries(value)) detail(child, path, `${name}.${key}`, row);
  } else if (reportColumns.includes(name)) {
   if (row) row[name] = value;
  } else visit(value, `${path}.${name}`);
 }
 function visit(value: unknown, path: string) {
  if (value === null || typeof value !== 'object') {
   count++;
   emit?.({ field: path, value });
   return;
  }
  if (Array.isArray(value)) {
   value.forEach((child, index) => visit(child, `${path}.${index}`));
   return;
  }
  const record = value as Record<string, unknown>;
  const layout = columnsFor(path);
  const group = layout && Object.hasOwn(record, layout.anchor) ? layout : undefined;
  for (const [key, child] of Object.entries(record)) {
   if (group?.columns.includes(key)) continue;
   const field = path ? `${path}.${key}` : key;
   if (!group || key !== group.anchor) {
    visit(child, field);
    continue;
   }
   count++;
   const row: ReportRow | undefined = emit && { field, value: child };
   for (const name of group.columns) {
    if (Object.hasOwn(record, name)) detail(record[name], path, name, row);
   }
   if (row) emit?.(row);
  }
 }
 visit(report, '');
 return count;
}

const cell = (value: unknown) => {
 if (value == null) return '""';
 const text = String(value);
 return '"' + (/^[\s\p{Cc}]*[=+\-@]/u.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
};

function csv(data: unknown) {
 const lines = [reportColumns.join(',')];
 visitReportRows(data, row => lines.push(reportColumns.map(key => cell(row[key])).join(',')));
 return lines.join('\r\n');
}

// JSON reports count the same records as CSV. Count through the end for an
// exact refusal without holding every row of an oversized report in memory.
export function reportExportBounds(report: { window: unknown }) {
 const bounds = { limit: 10000, rows: 0, complete: true, window: report.window };
 bounds.rows = visitReportRows({ ...report, bounds });
 bounds.complete = bounds.rows <= bounds.limit;
 return bounds;
}

export function reportExport(report: { window: unknown }, format: string) {
 const maxBytes = 8 * 1024 * 1024, action = 'Choose a narrower project scope or window.';
 const bounds = reportExportBounds(report), { limit, window } = bounds;
 if (!bounds.complete) return Response.json({ error: 'report_export_limit', matched: bounds.rows, limit, window, action }, { status: 413 });
 // Include the final row count in both encodings, including the bounds row itself.
 const data = { ...report, bounds };
 const body = format === 'csv' ? csv(data) : JSON.stringify(data);
 const bytes = new TextEncoder().encode(body);
 if (bytes.byteLength > maxBytes) return Response.json({ error: 'report_export_bytes', matched: bytes.byteLength, limit: maxBytes, window, action }, { status: 413 });
 return new Response(bytes, { headers: { 'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json', 'Content-Disposition': `attachment; filename="spool-report.${format}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
