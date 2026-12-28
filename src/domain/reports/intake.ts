import type { computeReport } from './index';

// Keep the report's existing refusal definition. Filter details, SDK discards
// and retries can overlap other counters and must not inflate this figure.
export const serverRefusal = (reason: string) => [
  'rate_limited', 'key_rate_limited', 'budget', 'rejected', 'invalid', 'oversized',
  'unregistered_release_or_build', 'missing_release_register_required',
].includes(reason);

export type IntakeReport = Pick<Awaited<ReturnType<typeof computeReport>>,
  'scope' | 'window' | 'generatedAt' | 'volume' | 'backlog' | 'metadata'> & {
  omission?: { projects: number };
  bounds?: { complete: boolean; rows: number; limit: number };
};

/** Interpret only a single project's completed receipt window. Keep observed
 * counters visible even when they cannot explain a zero in the backlog. */
export function intakeSummary(report: IntakeReport) {
  const { scope, window, generatedAt, volume, backlog, metadata, omission, bounds } = report;
  if (scope.projects.length !== 1 || backlog.newIssues !== 0) return null;
  const { intake, dropped, outcomeWindow, retention } = metadata;
  const outcomes = metadata.outcomes ?? [];
  const { from, to } = window;
  const accepted = outcomes.find(row => row.reason === 'accepted')?.count ?? 0;
  const refusals = outcomes.filter(row => row.count > 0 && serverRefusal(row.reason));
  const retries = outcomes.find(row => row.reason === 'duplicate')?.count ?? 0;

  function coverageGap() {
    if (!intake || !metadata.bounds?.complete || !metadata.outcomes || !outcomeWindow || retention?.length !== 1 ||
      omission?.projects || (bounds && (!bounds.complete || bounds.rows > bounds.limit)))
      return 'The report is incomplete. Run it again for one project and a narrower window.';
    if (to > generatedAt)
      return 'This window is still open. Run the report again after it ends.';
    if (from % 60000 || to % 60000 || from !== outcomeWindow.from || to !== outcomeWindow.to)
      return 'Counters can include receipts outside this window. Choose whole minutes.';
    if (retention[0].appliedCutoff !== null && retention[0].appliedCutoff > from)
      return 'Retention may have removed evidence in this window.';
    if (backlog.excludedIssues.length || backlog.end.excluded || intake.historicalEvents)
      return 'Issue history is incomplete or includes imported events.';
    const inside = (at: number | null | undefined) => at != null && at >= from && at < to;
    if (accepted !== volume.events || (accepted > 0) !== inside(intake.lastReceived) || (accepted > 0) !== (volume.issues > 0) ||
      refusals.reduce((sum, row) => sum + row.count, 0) !== dropped.serverRefused ||
      (refusals.length > 0) !== inside(intake.lastRefusedMinute))
      return 'Outcome counters and retained receipts do not agree.';
    if (dropped.filtered || dropped.clientDiscardedErrors || dropped.nativeClientDropped)
      return 'Filters or client drops limit the available evidence.';
    if (!accepted && !refusals.length && !retries && outcomes.some(row => row.count > 0))
      return 'Other receipts are present, but they do not establish error intake.';
  }
  const gap = coverageGap();
  const status = gap ? 'unknown'
    : accepted && refusals.length ? 'mixed'
    : accepted ? 'repeats'
    : refusals.length ? 'refused'
    : retries ? 'retries'
    : 'silent';
  return { status, gap, accepted, refusals, retries, intake } as const;
}
