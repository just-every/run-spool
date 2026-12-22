import { schema, endpoints } from '../../sentry-export.mjs';
import { day, hour, stamp, org, people, teams, projects, memberRow, assignee } from './people.mjs';
import { releases, releaseRows, dists } from './releases.mjs';
import { issueRow, detail } from './errors.mjs';
import { backlog } from './backlog.mjs';

const host = 'https://us.sentry.example.test';
/** One documented list request: pages of 100, the Link header, an empty last page. */
function pages(path, rows, query = {}) {
  const base = new URL(host + path); base.searchParams.set('per_page', '100');
  for (const [key, value] of Object.entries(query)) base.searchParams.set(key, value);
  const parts = []; for (let at = 0; at < rows.length || !at; at += 100) parts.push(rows.slice(at, at + 100));
  return parts.map((part, i) => {
    const url = new URL(base), next = new URL(base), cursor = `0:${(i + 1) * 100}:0`;
    if (i) url.searchParams.set('cursor', `0:${i * 100}:0`); next.searchParams.set('cursor', cursor);
    return { url: url.href, status: 200, link: `<${next.href}>; rel="next"; results="${i < parts.length - 1}"; cursor="${cursor}"`, body: JSON.stringify(part) };
  });
}
const alertRows = now => [{ id: '3301', name: 'Tell the team about new errors', project: 'bookings-web', trigger: 'first_seen_event' }, { id: '3302', name: 'API regressions', project: 'bookings-api', trigger: 'regression_event' }, { id: '3303', name: 'Mobile – many guests hit', project: 'bookings-mobile', trigger: 'first_seen_event', condition: { type: 'event_unique_user_frequency_count', comparison: { value: 50, interval: '1h' } } }]
  .map(row => ({ id: row.id, name: row.name, organizationId: org.id, createdBy: '7101', dateCreated: stamp(now - 400 * day), dateUpdated: stamp(now - 40 * day), enabled: true, environment: 'production', config: { frequency: 30 }, detectorIds: ['5' + row.id], lastTriggered: stamp(now - 5 * hour),
    triggers: { id: 't' + row.id, organizationId: org.id, logicType: 'any-short', conditions: [{ id: 'c' + row.id, type: row.trigger, comparison: true, conditionResult: true }], actions: [] },
    actionFilters: [{ id: 'f' + row.id, organizationId: org.id, logicType: 'all', conditions: row.condition ? [{ id: 'g' + row.id, conditionResult: true, ...row.condition }] : [], actions: [{ id: 'a' + row.id, type: 'email', integrationId: null, data: {}, config: { targetType: 'team', targetIdentifier: '9104', targetDisplay: null }, status: 'active' }] }] }));

/** Everything the documented reads return, in the capture format the exporter takes. `only` keeps the named issues, as [project, number]. */
export function capture(now, { extraEvents = [], only } = {}) {
  const errors = backlog(now).filter(row => !only || only.some(([project, n]) => row.project === project && row.n === n)), collections = [], add = (kind, project, responses, scope = {}) => collections.push({ kind, project, ...scope, responses });
  const root = endpoints(org.slug, '', '');
  add('projects', null, pages(root.projects, projects.map((row, i) => ({ id: row.id, slug: row.slug, name: row.name, platform: row.platform, dateCreated: stamp(now - (900 - i * 100) * day), environments: ['production', 'staging'], features: ['releases'], firstEvent: stamp(now - (899 - i * 100) * day), hasAccess: true,
    isMember: true, team: null, teams: teams.filter(team => team.projects.includes(row.slug)).map(({ id, slug, name }) => ({ id, slug, name })), latestRelease: { version: releases[row.slug].current } }))));
  add('releases', null, pages(root.releases, releaseRows(now)));
  add('teams', null, pages(root.teams, teams.map(team => ({ id: team.id, slug: team.slug, name: team.name, dateCreated: stamp(now - 880 * day), isMember: false, hasAccess: true, teamRole: null, isPending: false, memberCount: people.filter(row => row.teams.includes(team.slug)).length, avatar: { avatarType: 'letter_avatar', avatarUuid: null }, projects: projects.filter(row => team.projects.includes(row.slug)).map(({ id, slug, name }) => ({ id, slug, name })) }))));
  add('members', null, pages(root.members, people.map(row => memberRow(row, now))));
  for (const team of teams) add('team-members', null, pages(endpoints(org.slug, '', team.slug)['team-members'], people.filter(row => row.teams.includes(team.slug)).map(row => ({ ...memberRow(row, now), teamRole: null, teamSlug: team.slug }))), { team: team.slug });
  add('workflows', null, pages(root.workflows, alertRows(now)));
  add('detectors', null, pages(root.detectors, alertRows(now).map((row, i) => ({ id: '5' + row.id, projectId: projects[i].id, name: 'Error Monitor', description: null, type: 'error', workflowIds: [row.id], owner: null, createdBy: null, dateCreated: stamp(now - 400 * day), dateUpdated: stamp(now - 400 * day), dataSources: null, conditionGroup: null, config: {}, enabled: true }))));
  for (const project of projects) {
    const paths = endpoints(org.slug, project.slug), own = errors.filter(row => row.project === project.slug), rows = own.map(row => issueRow(row, now));
    add('keys', project.slug, pages(paths.keys, [{ id: 'k' + project.id, name: 'Default', label: 'Default', public: 'k' + project.id, secret: 's' + project.id, projectId: Number(project.id), isActive: true, rateLimit: null, dsn: { public: `https://k${project.id}@o${org.id}.ingest.us.sentry.example.test/${project.id}` }, dateCreated: stamp(now - 800 * day), browserSdkVersion: '10.x' }]));
    add('ownership', project.slug, [{ url: host + paths.ownership, status: 200, body: JSON.stringify({ raw: `path:*/checkout/* #${teams.find(team => team.projects[0] === project.slug).slug}\npath:*/payments/* idris@tidewren.example.test`, schema: { $version: 1, rules: [{ matcher: { type: 'path', pattern: '*/checkout/*' }, owners: [{ type: 'team', identifier: teams.find(team => team.projects[0] === project.slug).slug }] }, { matcher: { type: 'path', pattern: '*/payments/*' }, owners: [{ type: 'user', identifier: 'idris@tidewren.example.test' }] }] }, fallthrough: false, dateCreated: stamp(now - 300 * day), lastUpdated: stamp(now - 60 * day), isActive: true, autoAssignment: 'Auto Assign to Issue Owner', codeownersAutoSync: true }) }]);
    // An issue seen again while the list was being read comes back on a later page too.
    add('issues', project.slug, pages(paths.issues, [...rows, structuredClone(rows[Math.min(3, rows.length - 1)])], { query: '' }));
    const details = [...own.flatMap((row, i) => row.noEvent ? [] : [detail(row, rows[i], row.age ?? (row.n % 3 ? 'current' : 'old'), Date.parse(rows[i].lastSeen))]), ...extraEvents.filter(row => row.projectID === project.id)];
    add('events', project.slug, details.map(row => ({ url: `${host}${paths.events}${row.eventID}/`, status: 200, body: JSON.stringify(row) })));
  }
  return { schema, synthetic: true, organization: org, viewerMemberId: '8201', window: { start: stamp(now - 402 * day), end: stamp(now) },
    omissions: ['Issue notes and activity, uploaded source maps and each project\'s privacy settings are separate files or stay in the old account.', 'Three issues have no event left in the old account.'], collections };
}
/** Retrieve a Project: the privacy settings live here and nowhere in the capture. */
export const settings = {
  'bookings-web': { dataScrubber: true, dataScrubberDefaults: true, sensitiveFields: ['card_note', 'door_code'], safeFields: ['step'], scrubIPAddresses: true, relayPiiConfig: null, fingerprintingRules: '', groupingEnhancements: '', resolveAge: 0, allowedDomains: ['book.tidewren.example.test'] },
  'bookings-api': { dataScrubber: true, dataScrubberDefaults: true, sensitiveFields: ['allergy_note'], safeFields: [], scrubIPAddresses: true, relayPiiConfig: JSON.stringify({ rules: { 0: { type: 'pattern', pattern: 'GST-[0-9]{6}', redaction: { method: 'replace', text: '[guest]' } } }, applications: { '$string': ['0'] } }), fingerprintingRules: '', groupingEnhancements: '', resolveAge: 0, allowedDomains: ['*'] },
  'bookings-mobile': { dataScrubber: true, dataScrubberDefaults: true, sensitiveFields: ['push_phrase'], safeFields: [], scrubIPAddresses: false, relayPiiConfig: null, fingerprintingRules: '', groupingEnhancements: '', resolveAge: 0, allowedDomains: ['*'] },
};
export const projectDetails = () => projects.map(row => ({ id: row.id, slug: row.slug, name: row.name, platform: row.platform, ...settings[row.slug] }));
/** List an Issue's Comments, for the issues that have any. */
export const notes = now => backlog(now).flatMap(error => (error.notes ?? []).map((text, i) => ({ issue: issueRow(error, now).id, note: { id: `${issueRow(error, now).id}${i}`, type: 'note', data: { text }, dateCreated: stamp(error.last ?? now - (4 - i) * hour), user: assignee(['ngaio', 'idris'][i % 2]) } })));
export { dists };
