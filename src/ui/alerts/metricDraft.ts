// The form's draft of a project-metric rule, and its way to and from the saved configuration.
export type Dataset = 'errors' | 'transactions' | 'sessions';
export type MetricDraft = {
 dataset: Dataset; aggregate: string; thresholdType: 'above' | 'below'; critical: string; warning: string; resolve: string;
 transaction: string; transactionMatch: string;
};
type Measure = { dataset: Dataset; label: string } & Pick<MetricDraft, 'thresholdType' | 'critical' | 'warning' | 'resolve'>;
const above = (critical: string, warning: string, resolve: string) => ({ thresholdType: 'above' as const, critical, warning, resolve });
const below = (critical: string, warning: string, resolve: string) => ({ thresholdType: 'below' as const, critical, warning, resolve });
/** What a rule can measure, with the thresholds the form starts from. */
export const measures: Record<string, Measure> = {
 count: { dataset: 'errors', label: 'Error count', ...above('100', '50', '25') },
 users: { dataset: 'errors', label: 'Affected users', ...above('100', '50', '25') },
 p95_duration: { dataset: 'transactions', label: 'p95 transaction duration (ms)', ...above('100', '50', '25') },
 crash_free_rate: { dataset: 'sessions', label: 'Crash-free session rate (%)', ...below('99', '99.5', '99.8') },
 failure_rate: { dataset: 'sessions', label: 'Session failure rate (%)', ...above('1', '0.5', '0.2') },
 session_count: { dataset: 'sessions', label: 'Session count', ...above('100', '50', '25') },
};
export function measure(aggregate: string) { const { label, ...draft } = measures[aggregate]; return { aggregate, ...draft }; }
export const initialMetric: MetricDraft = { ...measure('count'), transaction: '', transactionMatch: 'glob' };

const threshold = (config: any, label: string) => String(config.triggers.find((trigger: any) => trigger.label === label)?.alertThreshold ?? '');
export function metricDraftOf(config: any): MetricDraft {
 return {
  dataset: config.dataset, aggregate: config.aggregate, thresholdType: config.thresholdType,
  critical: threshold(config, 'critical'), warning: threshold(config, 'warning'), resolve: String(config.resolveThreshold ?? ''),
  transaction: config.query.transaction?.value ?? '', transactionMatch: config.query.transaction?.op ?? 'glob',
 };
}
export function metricConfigOf(draft: MetricDraft, environment: string, tagKeys: string[], tags: Record<string, unknown>) {
 const { dataset, aggregate, thresholdType, critical, warning, resolve, transaction, transactionMatch } = draft;
 return {
  metric: 'aggregate', dataset, aggregate, filters: environment ? { environment } : {},
  query: dataset === 'errors' ? { tags } : dataset === 'transactions' && transaction ? { transaction: { op: transactionMatch, value: transaction } } : {},
  thresholdType, triggers: [{ label: 'critical', alertThreshold: Number(critical) }, ...(warning ? [{ label: 'warning', alertThreshold: Number(warning) }] : [])],
  resolveThreshold: resolve ? Number(resolve) : null, tagKeys,
 };
}
