import branding from '../../branding.json';
import { Details } from './Details';
import { hrefFor } from './location';
export const requiresRelease = (reason: string) => ['unregistered_release_or_build', 'missing_release_register_required'].includes(reason);
const admissionLabel = (reason: string) => ({ sentry_unsupported_statsd: 'Unsupported statsd items', sentry_unsupported_unknown: 'Unsupported unknown items', sentry_release_invalid_release_name:'Accepted with no release · invalid name',sentry_release_automatic_release_pattern:'Accepted with no release · name outside project pattern',accepted: 'Events received', duplicate: 'Already received', rejected: 'Rejected event', unregistered_release_or_build: 'Release or build not registered', missing_release_register_required: 'Event has no release', invalid: 'Invalid event', unauthorized: 'Invalid key', oversized: 'Event too large', key_rate_limited: 'Capture key rate limited', rate_limited: 'Rate limited', budget: 'Storage limit reached', conflict: 'Conflicting retry', storage_failure: 'Storage unavailable', client_report_invalid: 'Invalid SDK discard report', check_in_routed: 'Cron check-in forwarded to Uptime', check_in_unrouted: 'Cron check-in unrouted · no connection for this monitor', check_in_disabled: 'Cron check-in not routed · forwarding off', check_in_egress_unconfigured: 'Cron check-in not routed · egress unavailable', check_in_forward_failed: 'Cron check-in forward failed', check_in_refused: 'Cron check-in refused by a filter or limit', check_in_item_too_large: 'Cron check-in too large', check_in_invalid: 'Invalid cron check-in' } as Record<string, string>)[reason] ?? null;
const discardedIdentity = (reason: string) => /^client_discarded:([a-z][a-z0-9_]{0,31}):([a-z][a-z0-9_]{0,31})$/.exec(reason);
const words = (value: string) => value.replaceAll('_', ' ').replaceAll(':', ' · ');
const filters: Record<string, string> = { browser_extensions:'browser extension', legacy_browsers:'legacy browser', localhost:'localhost', crawlers:'crawler', react_hydration:'React hydration', chunk_load:'chunk load', ip_addresses:'IP address', messages:'message', releases:'release', environments:'environment', allowed_domains:'allowed domain' };
export function receiptLabel(reason: string): string {
  const label = admissionLabel(reason);
  if (label) return label;
  if (reason === 'filtered') return 'Filtered events';
  if (reason.startsWith('filtered:')) return `Filtered by ${filters[reason.slice(9)] ?? words(reason.slice(9))}`;
  const discarded = discardedIdentity(reason);
  if (discarded) return `SDK discarded · ${words(discarded[1])} · ${words(discarded[2])}`;
  const readable = words(reason.replace(/^sentry_/, ''));
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}
export function CaptureReceipts({ project, outcomes }: { project: string; outcomes: any }) {
  const rows = outcomes?.rows ?? [], registration = rows.some((row: any) => requiresRelease(row.reason));
  const admission = rows.filter((row: any) => !discardedIdentity(row.reason)), discarded = rows.filter((row: any) => discardedIdentity(row.reason));
  return <><h2>Capture receipts</h2>{admission.length ? <dl>{admission.map((row: any) => <div key={row.reason}><dt>{receiptLabel(row.reason)}</dt><dd>{row.count}</dd></div>)}</dl> : <p>No events received in the last 24 hours.</p>}{discarded.length > 0 && <><h3>SDK discarded</h3><dl>{discarded.map((row: any) => { const [, category, reason] = discardedIdentity(row.reason)!; return <div key={row.reason}><dt>{category.replaceAll('_', ' ')} · {reason.replaceAll('_', ' ')}</dt><dd>{row.count}</dd></div>; })}</dl></>}{registration && <p>These events were rejected. <a className="inline-link" href={hrefFor(project, 'releases')}>Register the release and build</a>, then reproduce the error in your application. Registration does not recover rejected events.</p>}<Details title="Capture receipts"><p>Received by {branding.name} in the last 24 hours. SDK discarded counts are reported before sending and are separate from received events.</p><pre>{JSON.stringify(outcomes, null, 2)}</pre></Details></>;
}
