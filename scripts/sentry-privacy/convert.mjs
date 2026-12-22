import { createHash } from 'node:crypto';
import { safeRegex } from '../../src/domain/scrubbing/patterns.ts';

/** The native project the importer makes for one Sentry project. */
export const nativeProject = (organization, slug) =>
  'sentry-' + createHash('sha256').update(JSON.stringify([organization, slug])).digest('hex').slice(0, 32);

const patterns = { creditcard: 'credit_card', ip: 'ip_address', email: 'email', password: 'password', us_ssn: 'us_ssn', bearer: 'auth_token', pattern: 'regex' };
const everywhere = ['$message', '$exception.value', '$logentry.params', '$breadcrumbs.message', '$frame.vars.**'];
const known = new Map([
  ['$string', everywhere], ['**', everywhere], ['$message', ['$message']], ['$logentry.formatted', ['$message']], ['logentry.formatted', ['$message']],
  ['$error.value', ['$exception.value']], ['exception.values.*.value', ['$exception.value']],
  ['$breadcrumb.message', ['$breadcrumbs.message']], ['breadcrumbs.values.*.message', ['$breadcrumbs.message']],
  ['$frame.vars', ['$frame.vars.**']], ['$frame.vars.**', ['$frame.vars.**']],
]);
const name = /^[\w-]{1,128}$/;
/** One Sentry source, such as extra.order_note or $string, as Spool selectors. */
function selectors(source) {
  if (known.has(source)) return known.get(source);
  const path = source.replace(/^\$(?=user\.)/, '').replace(/^\$http\./, 'request.').replace(/^\$breadcrumb\./, 'breadcrumbs.').replace(/^breadcrumbs\.values\.\*\./, 'breadcrumbs.');
  if (/^(?:request\.headers|extra|contexts|tags|user|breadcrumbs\.data)\.[\w-]+(?:\.[\w-]+)*$/.test(path)) return ['$' + path];
  return /^\$frame\.vars\.[\w-]+(?:\.[\w-]+)*$/.test(source) ? [source] : [];
}
/** Advanced rules name their rule under each source they apply to. */
function advanced(config, policy, review) {
  const { rules = {}, applications = {} } = config;
  for (const [source, ids] of Object.entries(applications)) for (const id of ids) {
    const rule = rules[id] ?? { type: String(id).replace(/^@/, '').split(':')[0], redaction: { method: String(id).split(':')[1] ?? 'replace' } };
    const label = `Advanced rule ${id} on ${source}`, method = rule.redaction?.method ?? 'replace';
    const sources = source.split('||').map(part => part.trim());
    for (const part of sources) {
      const targets = selectors(part);
      if (rule.type === 'anything') {
        const names = targets.length ? targets : name.test(part) ? [part] : [];
        if (names.length) policy.sensitiveFields.push(...names); else review.push(`${label}: Spool has no matching field selector. Hide it in the app before it is sent.`);
        continue;
      }
      const pattern = patterns[rule.type];
      if (!targets.length || !pattern) { review.push(`${label}: Spool has no equivalent. Hide it in the app before it is sent.`); continue; }
      if (pattern === 'regex') try { safeRegex(rule.pattern); } catch (error) { review.push(`${label}: Spool refuses this expression (${error.message}). Write a simpler one or hide it in the app.`); continue; }
      for (const selector of targets) policy.rules.push({ id: `sentry-${policy.rules.length + 1}`, selector, pattern, ...pattern === 'regex' ? { regex: rule.pattern } : {},
        method: ['mask', 'hash', 'remove'].includes(method) ? method : 'replace', ...['mask', 'hash', 'remove'].includes(method) ? {} : { replacement: rule.redaction?.text ?? '[Filtered]' } });
      review.push(`${label}: Spool changes the whole text that matches, not only the matching part.`);
      if (targets === everywhere) review.push(`${label}: also covers extra data, tags and request data in Sentry. Name those fields yourself if they can hold it.`);
    }
  }
}
/** One project's Spool scrubbing policy from Sentry's own project (and organization) settings. */
export function scrubbingDraft(project, organization = {}) {
  const policy = { version: 1, browserErrors: { preventIp: false, dropUser: false, fields: [] }, sensitiveFields: [], safeFields: [], rules: [] }, review = [];
  for (const [owner, settings] of [['Organization', organization], ['Project', project]]) {
    for (const [from, to] of [['sensitiveFields', policy.sensitiveFields], ['safeFields', policy.safeFields]]) for (const entry of settings[from] ?? []) {
      const names = name.test(entry) ? [entry] : selectors(entry);
      if (names.length) to.push(...names); else review.push(`${owner} ${from} "${entry}": not a field name Spool accepts.`);
    }
    if (settings.scrubIPAddresses) policy.browserErrors.preventIp = true;
    if (settings.relayPiiConfig) advanced(typeof settings.relayPiiConfig === 'string' ? JSON.parse(settings.relayPiiConfig) : settings.relayPiiConfig, policy, review);
  }
  // Sentry hides these names by default; Spool's own defaults cover the rest.
  if (project.dataScrubber && project.dataScrubberDefaults) policy.sensitiveFields.push('credentials', 'token', 'bearer', 'auth', 'mysql_pwd');
  if (policy.browserErrors.preventIp) policy.rules.push({ id: 'sentry-user-ip', selector: '$user.ip_address', pattern: 'ip_address', method: 'remove' });
  policy.sensitiveFields = [...new Set(policy.sensitiveFields)]; policy.safeFields = [...new Set(policy.safeFields)];
  if (policy.sensitiveFields.length) review.push('Sentry also hides a field whose name or text only contains one of these words. Spool matches the exact name. Add each longer name your app sends.');
  if (project.sensitiveFields === undefined) review.push('This response carries no privacy settings. Use Retrieve a Project, not the project list.');
  return { policy, review };
}
