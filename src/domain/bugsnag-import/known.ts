import { contextKey, exceptionTypes, fingerprintKey, nativeKeys, placeKey, sentryPlace, vendored } from '../sentry-import/known-keys';
import { bugsnagEvent } from './event';

const list = (value: any): any[] => Array.isArray(value) ? value : [];
/** The failing line of an exported frame and its neighbours. Bugsnag's `code` maps line numbers to text. */
const shown = (frame: any, at = 0) => {
  const text = frame?.code?.[String(Number(frame.line_number ?? frame.lineNumber) + at)];
  return typeof text === 'string' ? text : '';
};
/** The keys one exported Bugsnag event gives its error: the exact live basis, the place in the
 * source an SDK would name, and the source-mapped place Bugsnag shows (see known-keys.ts). */
export function bugsnagKeys(project: string, data: any, org: string, source: string): string[] {
  const line = (frame: any) => ({ context_line: shown(frame) || undefined });
  const sentry = bugsnagEvent(data, org, source, line).event.sentry!, types = exceptionTypes(sentry);
  const frames = list(data.exceptions[0]?.stacktrace).filter(frame => (frame?.in_project ?? frame?.inProject) !== false && !vendored(frame?.file ?? ''));
  return [...nativeKeys(project, sentry), ...placeKey(types, sentryPlace(sentry)),
    ...contextKey(types, frames.map(frame => frame.file ?? ''), [-1, 0, 1].map(at => shown(frames[0], at)))];
}
/** A grouping hash the app set itself. Bugsnag names no field for it, so only a single value is read as one. */
export function groupingHashKeys(error: any): string[] {
  const values = error.grouping_reason === 'user_defined' ? Object.values(error.grouping_fields ?? {}) : [];
  return values.length === 1 && typeof values[0] === 'string' && values[0] ? [fingerprintKey([values[0]])] : [];
}

const positive = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
/** When a snoozed error comes back, in the fields the shared issue decision reads. A rate over several
 * hours has no equal here and is reported as not carried. */
export function snoozeDetails(error: any): Record<string, unknown> | undefined {
  const rule = error.status === 'snoozed' ? error.reopen_rules : undefined;
  if (rule?.reopen_if === 'occurs_after' && typeof rule.reopen_after === 'string') return { ignoreUntil: rule.reopen_after };
  if (rule?.reopen_if === 'n_additional_users' && positive(rule.additional_users)) return { ignoreUserCount: rule.additional_users };
  if (rule?.reopen_if !== 'n_additional_occurrences') return undefined;
  const total = error.unthrottled_occurrence_count ?? error.events, left = rule.occurrence_threshold - total;
  if (Number.isSafeInteger(left)) return { ignoreCount: Math.max(1, left) };
  return positive(rule.additional_occurrences) ? { ignoreCount: rule.additional_occurrences } : undefined;
}
