import { useCallback, useEffect, useState } from 'react';
import { stateLabel } from './shared';
import { releaseLabel } from './releaseLabels';
export type IssuePriority = 'high' | 'medium' | 'low';
export interface Issue { imported_issue?: string; continued_in?: string; id: string; project: string; title: string; state: string; count: number; first_seen: number; last_seen: number; revision: number; priority: IssuePriority; assignee?: string | null; releases?: string[]; last_release?: string; attention?: Alert | null; review_pending?: 0 | 1; short_id?: string | null; sentry_short_id?: string; sentry_count?: number; client_dropped?: number }
export interface Alert { id: string; issue: string; kind: string; created: number; payload?: { release?: { name: string; build: string; sequence: number } } | null }
export function issueAlert(issue: Issue) {
  if (issue.state === 'resolved' || issue.state === 'suppressed') return undefined;
  return issue.attention ?? undefined;
}
export function issueStatusLabel(state: string, alert?: Alert) {
  return state === 'open' && alert?.kind === 'regression' ? 'Reopened' : stateLabel(state);
}
// A filter or bulk preview only has the stored state, without the alert that distinguishes a regression.
export function issueStatusGroup(state: string) {
  return state === 'open' ? 'New or reopened' : stateLabel(state);
}
export function attentionLabel(alert?: Alert, uncertainTiming = false) {
  if (!alert) return '';
  if (alert.kind === 'new_issue') return 'New';
  if (uncertainTiming) return `Reopening report · ${releaseLabel(alert.payload?.release?.name)}`;
  return alert.payload?.release?.name ? `Regressed in ${alert.payload.release.name}` : 'Regressed';
}
export function useAttention(project: string, issues: Issue[]) {
  const storageKey = `spool.viewed-alerts.${project}`;
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState('');
  useEffect(() => {
    let ids: unknown;
    try { ids = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); } catch { ids = []; }
    setSeen(new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [])); setLoaded(project);
  }, [project, storageKey]);
  const markViewed = useCallback((id: string) => {
    if (loaded !== project) return;
    setSeen(previous => {
      if (previous.has(id)) return previous;
      const next = new Set(previous); next.add(id);
      // Reading other issues must not evict an unresolved issue's viewing fact.
      try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch { /* In-memory viewing still works for this session. */ }
      return next;
    });
  }, [loaded, project, storageKey]);
  const unseen = (alert?: Alert) => !!alert && loaded === project && !seen.has(alert.id);
  return { unseen, markViewed, count: issues.filter(issue => unseen(issueAlert(issue))).length };
}
/** Repeats the SDK counted but did not send. They belong beside every count of received events, or a noisy error looks small. */
export const notSent = (issue: Pick<Issue, 'client_dropped'>) => issue.client_dropped ? `${issue.client_dropped.toLocaleString('en-US')} more not sent` : '';
/** The tracker an imported project came from. */
export const trackerName = (project: string) => project.startsWith('bugsnag-') ? 'Bugsnag' : 'Sentry';
/** An imported Sentry issue counts Sentry's total beside the events Spool copied, or received since for the issue that continues it; a native issue its own events. */
export const occurrences = (issue: Pick<Issue, 'count' | 'sentry_count' | 'imported_issue' | 'client_dropped'>) =>
  issue.sentry_count === undefined ? [issue.count.toLocaleString('en-US'), notSent(issue)].filter(Boolean).join(' · ') : `${issue.sentry_count.toLocaleString('en-US')} in Sentry · ${issue.count.toLocaleString('en-US')} ${issue.imported_issue ? 'received here' : 'copied'}`;
