import branding from '../../branding.json';
/** An issue's short ID. An imported Sentry issue shows Sentry's, marked as Sentry's,
 * with Spool's own (the one commits and alerts use) on hover. */
export function ShortId({ issue }: { issue: { short_id?: string | null; sentry_short_id?: string } }) {
  if (issue.sentry_short_id) return <code className="short-id" title={`Sentry's short ID. ${branding.name}'s short ID: ${issue.short_id ?? 'not assigned'}`}>Sentry {issue.sentry_short_id}</code>;
  return issue.short_id ? <code className="short-id" title="Short ID">{issue.short_id}</code> : null;
}
