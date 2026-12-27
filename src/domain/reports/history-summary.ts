import type { computeReport } from './index';
import type { ExcludedIssue } from './types';

// This is a view of an existing report, including previously downloaded ones.
// Adding these fields to the report itself would charge both ordinary exports
// for the same facts twice, once for every bucket and exclusion.
export type HistoryReport = Pick<Awaited<ReturnType<typeof computeReport>>,
  'window' | 'scope' | 'volume' | 'buckets' | 'backlog' | 'durations' | 'review'>;

const issueKey = ({ project, issue }: ExcludedIssue) => JSON.stringify([project, issue]);

function byReason(rows: ExcludedIssue[]) {
  // Consecutive regressions can leave the same issue missing the same time
  // more than once. Keep its multiplicity without listing identical lines.
  type Entry = { project: string; issue: string; count: number };
  const groups = new Map<string, Map<string, Entry>>();
  for (const row of rows) {
    const group = groups.get(row.reason) ?? new Map<string, Entry>();
    const key = issueKey(row);
    const entry = group.get(key) ?? { project: row.project, issue: row.issue, count: 0 };
    entry.count++;
    group.set(key, entry);
    groups.set(row.reason, group);
  }
  return [...groups].map(([reason, group]) => {
    const entries = [...group.values()];
    return { reason, entries, count: entries.reduce((n, row) => n + row.count, 0) };
  });
}

export function historySummary({ backlog, durations, buckets }: HistoryReport) {
  // The old duration lists mix issue-level history gaps (also in the backlog)
  // with one entry per unfinished cycle. Only the latter have a known start.
  const unavailable = new Set(backlog.excludedIssues.map(issueKey));
  function timing({ count, medianMs, p90Ms, excludedIssues }: typeof durations.acknowledge) {
    const incomplete = excludedIssues.filter(row => !unavailable.has(issueKey(row)));
    return { count, medianMs, p90Ms, missing: incomplete.length, reasons: byReason(incomplete) };
  }
  const totals = { events: 0, newIssues: 0, regressions: 0, resolutions: 0 };
  for (const day of buckets) {
    totals.events += day.events;
    totals.newIssues += day.newIssues;
    totals.regressions += day.regressions;
    totals.resolutions += day.resolutions;
  }
  return {
    totals,
    cycles: backlog.newIssues + backlog.regressions,
    acknowledgement: timing(durations.acknowledge),
    resolution: timing(durations.repair),
    unavailable: byReason(backlog.excludedIssues),
  };
}
