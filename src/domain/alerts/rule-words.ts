import { names, type MetricConfig } from './metric-rules';
import type { RuleConfig } from './filters';
import type { AlertKind } from './types';

/** What an alert rule does, in words its owner can agree to. */
export type RuleTerms = { kinds: string[]; windowMs: number; threshold: number; config: RuleConfig | MetricConfig };

const every = (minutes: number) => { const span = spanOf(minutes); return span.startsWith('1 ') ? span.slice(2) : span; };
function spanOf(minutes: number) {
 const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, 'day'] : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
 return `${n} ${unit}${n === 1 ? '' : 's'}`;
}
const condition = (key: string, value: unknown) => {
 if (typeof value !== 'object' || !value) return `${key} is ${value}`;
 const { op, value: wanted } = value as { op: string; value?: string };
 return `${key} ${op.replaceAll('_', ' ')}${wanted === undefined ? '' : ' ' + wanted}`;
};

function burst(rule: RuleTerms, config: RuleConfig, span: string) {
 const n = rule.threshold;
 if (config.metric === 'users') return `one error reaches more than ${n} ${n === 1 ? 'person' : 'people'} within ${span}`;
 if (config.metric === 'session_percent') return `one error hits at least ${n}% of sessions within ${span}`;
 if (config.metric === 'baseline') return `one error happens at least ${n} times as often as usual within ${span}`;
 return n === 1 ? 'any error happens, even once and even if it is already known' : `one error happens at least ${n} times within ${span}`;
}

/** When the rule sends: one line for each event it watches, and how soon a counted one is sent. */
export function ruleMoments(rule: RuleTerms): string[] {
 const span = spanOf(rule.windowMs / 60000), config = rule.config;
 if (config.metric === 'aggregate') {
  const beyond = config.thresholdType === 'above' ? 'above' : 'below';
  return [`Sends when ${names[config.aggregate]} over ${span} goes ${beyond} ${config.triggers.map(t => `${t.alertThreshold} (${t.label})`).join(' or ')}, and when it recovers`];
 }
 const moments: Record<Exclude<AlertKind, 'metric'>, string> = {
  new_issue: 'an error is seen for the first time',
  regression: 'an error marked as fixed comes back',
  reactivation: 'an error that was set aside starts again',
  spike: burst(rule, config, span),
 };
 return [...rule.kinds.map(kind => `Sends when ${moments[kind as keyof typeof moments]}`),
  ...rule.kinds.includes('spike') ? [`It counts in steps of ${span}: the message leaves shortly after the step with the error ends`] : []];
}

/** How often the rule can send at most. */
export function ruleRate(rule: RuleTerms): string {
 const { config } = rule, span = every(rule.windowMs / 60000);
 if (config.metric === 'aggregate') return 'At most one message each time the level changes';
 if (config.actionIntervalMinutes) return `At most one message per error every ${every(config.actionIntervalMinutes)}`;
 const once = [rule.kinds.includes('new_issue') && 'once when it is new', rule.kinds.some(kind => ['regression', 'reactivation'].includes(kind)) && 'once each time it comes back',
  rule.kinds.includes('spike') && `once every ${span} while it goes on`].filter(Boolean);
 return `At most, for each error: ${once.join(', ')}. There is no limit on how many different errors it reports`;
}

/** Which errors count, when the rule looks at only some of them. */
export function ruleLimits(config: RuleTerms['config']): string | null {
 const { filters } = config, query = config.metric === 'aggregate' ? config.query : undefined;
 const limits = [
  filters.environment && `environment ${filters.environment}`,
  'level' in filters && filters.level && `severity ${filters.levelMatch === 'gte' ? 'at least ' : filters.levelMatch === 'lte' ? 'at most ' : ''}${filters.level}`,
  'release' in filters && filters.release !== undefined && `release ${filters.release || 'not named'}`,
  ...Object.entries({ ...'tags' in filters ? filters.tags : {}, ...query?.tags }).map(([key, value]) => condition(key, value)),
  query?.transaction && condition('transaction', query.transaction),
 ].filter(Boolean);
 return limits.length ? `Only errors with ${limits.join(', ')}` : null;
}
