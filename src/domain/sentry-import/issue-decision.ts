import { scrub } from '../privacy';

/** What people had decided about an issue in Sentry when it was captured. It
 * travels in the imported issue's source record beside its label. */
export interface Archived { mode: 'until' | 'count' | 'users' | 'escalating'; value: number }
export interface Resolution { mode: 'plain' | 'current' | 'next'; release?: string }
export interface IssueDecision { priority?: 'high' | 'medium' | 'low'; archived?: Archived; resolution?: Resolution }

const positive = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
/** Sentry forecasts an escalation itself and does not export the forecast. The
 * busiest hour it reports, or the issue's average hour when that is higher, stands in. */
function busiestHour(data: any): number {
  const hours: unknown[] = Array.isArray(data.stats?.['24h']) ? data.stats['24h'].map((row: any) => row?.[1]) : [];
  const span = Math.max(1, (Date.parse(data.lastSeen) - Date.parse(data.firstSeen)) / 3600000);
  return Math.max(1, Math.ceil(Number(data.count) / span) || 0, ...hours.filter(positive));
}
function archived(data: any): Archived | undefined {
  const { ignoreUntil, ignoreCount, ignoreUserCount } = data.statusDetails ?? {}, until = Date.parse(ignoreUntil);
  if (positive(until)) return { mode: 'until', value: until };
  if (positive(ignoreCount)) return { mode: 'count', value: ignoreCount };
  if (positive(ignoreUserCount)) return { mode: 'users', value: ignoreUserCount };
  if (data.substatus === 'archived_until_escalating') return { mode: 'escalating', value: busiestHour(data) };
}
function resolution(data: any): Resolution {
  const { inRelease, inNextRelease, inCommit } = data.statusDetails ?? {};
  if (typeof inRelease === 'string' && inRelease && inRelease.length <= 200) return { mode: 'current', release: inRelease };
  return { mode: inNextRelease || inCommit ? 'next' : 'plain' };
}
export function issueDecision(data: any): IssueDecision {
  const condition = data.status === 'ignored' ? archived(data) : undefined;
  return { ...['high', 'medium', 'low'].includes(data.priority) ? { priority: data.priority } : {}, ...condition ? { archived: condition } : {},
    ...data.status === 'resolved' && data.statusDetails ? { resolution: resolution(data) } : {} };
}
/** The source values the decision used, for the import's field accounting: [path, value]. */
export function decisionFields(data: any): [string, unknown][] {
  const { priority, archived, resolution } = issueDecision(data), details = data.statusDetails ?? {}, used: [string, unknown][] = [];
  if (priority) used.push(['priority', priority]);
  if (archived?.mode === 'escalating') used.push(['substatus', data.substatus]);
  const field = archived && { until: 'ignoreUntil', count: 'ignoreCount', users: 'ignoreUserCount', escalating: undefined }[archived.mode]
    || resolution && (resolution.release ? 'inRelease' : resolution.mode === 'next' && (details.inNextRelease ? 'inNextRelease' : 'inCommit'));
  if (field) used.push(['statusDetails/' + field, details[field]]);
  return used;
}

const only = (value: any, keys: string[]) => !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));
/** The shape an archive accepts. */
export const storedDecision = ({ priority, archived, resolution }: any) => (priority === undefined || ['high', 'medium', 'low'].includes(priority))
  && (archived === undefined || only(archived, ['mode', 'value']) && ['until', 'count', 'users', 'escalating'].includes(archived.mode) && positive(archived.value))
  && (resolution === undefined || only(resolution, ['mode', 'release']) && ['plain', 'current', 'next'].includes(resolution.mode)
    && (resolution.release === undefined || typeof resolution.release === 'string' && resolution.release.length > 0 && resolution.release.length <= 200));

export const importedSuppression = (issue: string) => 'sentry-archive-' + issue;
/** Why the archive ends, in the words its owner sees. */
export function archiveReason({ mode, value }: Archived, vendor?: string): string {
  const where = vendor === 'bugsnag' ? 'Snoozed in Bugsnag' : 'Archived in Sentry';
  return scrub({ until: `${where} until ${new Date(value).toISOString()}`, count: `${where} until it happens ${value} more times`,
    users: `${where} until it affects ${value} more people`, escalating: `${where} until it escalates (above ${value} an hour)` }[mode]);
}
/** The priority an import set, so an owner's later choice is told apart from it. */
export const importedPrioritySql = (issue: string) => `(SELECT json_extract(m.source,'$.priority') FROM sentry_import_targets m WHERE m.kind='issue' AND m.id=${issue})`;
