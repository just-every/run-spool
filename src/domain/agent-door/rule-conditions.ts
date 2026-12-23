import type { Bindings } from '../../auth/bindings';

/** The conditions a rule saved by an agent will have. An agent names the ones it means to change.
 * What a rule already filters on stays, so turning one off and on again cannot make it alert on more. */
export async function ruleConditions(env: Pick<Bindings, 'DB'>, args: Record<string, any>) {
 const row = args.id ? await env.DB.prepare('SELECT config FROM alert_rule_configs WHERE project=? AND rule_id=?').bind(args.project, args.id).first<{ config: string }>() : null;
 const saved = row ? JSON.parse(row.config) : undefined;
 if (!args.conditions || saved?.metric === 'aggregate') return saved;
 const { minUsers, environment, level } = args.conditions, { minUsers: _minUsers, ...kept } = saved ?? { metric: 'count', filters: {}, tagKeys: [] };
 const { environment: _environment, level: _level, levelMatch: _levelMatch, ...filters } = kept.filters;
 return { ...kept, filters: { ...filters, ...environment === undefined ? {} : { environment }, ...level === undefined ? {} : { level, levelMatch: 'gte' } }, ...minUsers === undefined ? {} : { minUsers } };
}
