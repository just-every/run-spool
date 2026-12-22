import { createHash } from 'node:crypto';
import { day, hour, stamp, assignee, projects, org } from './people.mjs';
import { releases, dists, bundles } from './releases.mjs';

/** Each error is defined once. The SDK's wire event and Sentry's event detail
 * are both drawn from that definition, so a repeat in the week after the move is
 * the same error by construction. */
const places = {
  'bookings-web': { folder: 'src', ext: 'tsx', modules: ['calendar/SlotGrid', 'checkout/Payment', 'account/Profile', 'search/Filters', 'staff/Rota', 'gifts/Voucher'],
    names: ['openSlot', 'renderTotal', 'applyFilter', 'saveProfile', 'loadRota', 'redeem', 'formatPrice', 'mergeCart', 'pickDate', 'focusRow'], types: ['TypeError', 'RangeError', 'ApiError', 'Error'], caller: ['src/app/dispatch.ts', 'dispatchAction'] },
  'bookings-api': { folder: 'bookings', ext: 'py', modules: ['slots/service', 'payments/gateway', 'accounts/views', 'search/index', 'rota/tasks', 'vouchers/models'],
    names: ['reserve_slot', 'capture_payment', 'update_profile', 'rebuild_index', 'publish_rota', 'redeem_voucher', 'price_quote', 'sync_calendar', 'expire_hold', 'notify_guest'], types: ['ValueError', 'KeyError', 'IntegrityError', 'TimeoutError'], caller: ['bookings/web/views.py', 'dispatch'] },
  'bookings-mobile': { folder: 'app', ext: 'ts', modules: ['screens/Home', 'screens/Booking', 'sync/Queue', 'push/Token', 'wallet/Pass', 'offline/Store'],
    names: ['openBooking', 'flushQueue', 'registerToken', 'addPass', 'readStore', 'renderHome', 'retrySync', 'parseLink', 'saveDraft', 'showSheet'], types: ['TypeError', 'NetworkError', 'SyntaxError', 'Error'], caller: ['app/root/navigation.ts', 'navigate'] },
};
const values = ['Cannot read properties of undefined (reading \'%s\')', 'Réservation %s introuvable', '予約 %s が見つかりません', 'Timed out after 30000ms waiting for %s', 'Unexpected token < in JSON for %s', 'لا يمكن العثور على %s', '%s is not a function', 'Konto %s wurde gesperrt'];
const hex = (...parts) => createHash('sha256').update(parts.join(':')).digest('hex');
export const eventIdOf = (...parts) => { const h = hex(...parts); return h.slice(0, 12) + '4' + h.slice(13, 16) + '8' + h.slice(17, 32); };
/** The n-th place in a project's source: its own file, function, line and text. */
export function place(project, n) {
  const p = places[project], module = p.modules[n % p.modules.length], fn = p.names[Math.floor(n / p.modules.length) % p.names.length], turn = Math.floor(n / (p.modules.length * p.names.length));
  const name = fn + (turn ? (p.ext === 'py' ? '_' + turn : 'V' + turn) : ''), word = p.modules[n % p.modules.length].split('/')[1].toLowerCase() + n;
  return { file: `${p.folder}/${module}.${p.ext}`, name, line: 12 + (n * 7) % 380, text: p.ext === 'py' ? `result = ${name}_step(request, ${word})` : `return ${name}Step(state, ${word});`,
    type: p.types[n % p.types.length], value: values[n % values.length].replace('%s', word), caller: { file: p.caller[0], name: p.caller[1], line: 41, text: p.ext === 'py' ? 'return handler(request, *args)' : 'return next(action);' } };
}
export const define = (project, n, extra = {}) => ({ project, n, ...place(project, n), ...extra });
const shift = { old: 0, current: 0, today: 9 };
const minified = { old: n => 'a' + n.toString(36), current: n => 'b' + n.toString(36), today: n => 'c' + (n * 3 + 7).toString(36) };
/** Column of a source line in the one-line bundle of a release; source maps are written from the same numbers. */
export const column = (age, n, caller) => 1000 + (caller ? 0 : 40 + n * 40) + { old: 0, current: 5, today: 13 }[age];
export function frames(error, age) {
  const { project, n } = error, python = project === 'bookings-api';
  const at = (spot, caller) => {
    const line = spot.line + (caller ? 0 : shift[age]);
    const shown = { filename: python ? spot.file.replace('bookings/', 'bookings/') : './' + spot.file, absPath: python ? '/srv/api/' + spot.file : 'webpack:///./' + spot.file, module: python ? spot.file.replace(/\.py$/, '').replaceAll('/', '.') : spot.file.replace(/\.\w+$/, ''),
      function: spot.name, lineNo: line, colNo: python ? null : 9, inApp: true, context: [[line - 1, python ? '' : `function ${spot.name}(state, action, next, door, deposit) {`], [line, '    ' + spot.text], [line + 1, '}']], vars: python ? { step: "'reserve'" } : null, package: null, platform: null, instructionAddr: null, symbolAddr: null, symbol: null, trust: null, errors: null };
    if (python) return { shown, sent: { filename: shown.filename, abs_path: shown.absPath, module: shown.module, function: spot.name, lineno: line, in_app: true, pre_context: [''], context_line: '    ' + spot.text, post_context: ['}'], vars: { step: "'reserve'" } } };
    const url = bundles[project][age], name = caller ? 'd' : minified[age](n), colno = column(age, n, caller);
    return { shown, sent: { filename: url, function: name, lineno: 1, colno, in_app: true },
      raw: { ...shown, filename: url.replace(/^https:\/\/[^/]+/, ''), absPath: url, module: null, function: name, lineNo: 1, colNo: colno, context: [[1, '{snip}']] } };
  };
  return [at(error.caller, true), at(error, false)];
}
const secretContext = { card: { note: 'left at the desk' } };
/** What the SDK posts. */
export function wire(error, age, id, extra = {}) {
  const rows = frames(error, age).map(row => row.sent), python = error.project === 'bookings-api';
  const chain = error.cause ? [{ type: error.cause.type, value: error.cause.value, module: 'django.db.utils', stacktrace: { frames: rows.slice(1) }, mechanism: { type: 'chained', handled: true, exception_id: 1, parent_id: 0 } }] : [];
  return { event_id: id, platform: python ? 'python' : 'javascript', level: 'error', release: releases[error.project][age], ...dists[error.project] ? { dist: dists[error.project][age] } : {}, environment: 'production',
    sdk: { name: { 'bookings-web': 'sentry.javascript.react', 'bookings-api': 'sentry.python.django', 'bookings-mobile': 'sentry.javascript.react-native' }[error.project], version: python ? '2.44.0' : '10.27.0' },
    ...error.fingerprint ? { fingerprint: error.fingerprint } : {},
    ...error.message ? { message: error.message } : { exception: { values: [...chain, { type: error.type, value: error.value, stacktrace: { frames: rows }, mechanism: { type: python ? 'django' : 'generic', handled: python, ...error.cause ? { exception_id: 0 } : {} } }] } }, ...extra };
}
/** Sentry's own detail of the same event, as Retrieve an Event for a Project answers it. */
export function detail(error, issue, age, time) {
  const rows = frames(error, age), python = error.project === 'bookings-api', project = projects.find(row => row.slug === error.project);
  const stack = part => ({ frames: rows.map(row => row[part]), framesOmitted: null, registers: null, hasSystemFrames: false });
  const mechanism = extra => ({ type: python ? 'django' : 'generic', handled: python, ...extra });
  const chain = error.cause ? [{ type: error.cause.type, value: error.cause.value, module: 'django.db.utils', mechanism: mechanism({ type: 'chained', handled: true, exception_id: 1, parent_id: 0 }), stacktrace: { ...stack('shown'), frames: rows.slice(1).map(row => row.shown) }, rawStacktrace: null, threadId: null }] : [];
  const entries = error.message ? [{ type: 'message', data: { formatted: error.message, message: null, params: null } }]
    : [{ type: 'exception', data: { values: [...chain, { type: error.type, value: error.value, module: null, threadId: null, mechanism: mechanism(error.cause ? { exception_id: 0 } : {}), stacktrace: stack('shown'), rawStacktrace: python ? null : stack('raw') }], hasSystemFrames: false, excOmitted: null } }];
  const crumbs = error.large ? 220 : 2;
  entries.push({ type: 'breadcrumbs', data: { values: Array.from({ length: crumbs }, (_, i) => ({ type: 'default', category: 'ui.click', level: 'info', timestamp: stamp(time - (crumbs - i) * 1000), message: error.large ? `step ${i} ${'opened the busy season planner '.repeat(4)}` : `button ${i}`, data: null, event_id: null })) } });
  entries.push({ type: 'request', data: { method: 'POST', url: 'https://book.tidewren.example.test/checkout', query: [], fragment: null, data: { card_note: '[Filtered]', step: 'pay' }, headers: [['User-Agent', 'Synthetic/1.0']], cookies: [], env: null, inferredContentType: 'application/json' } });
  const version = releases[error.project][age];
  return { id: eventIdOf(error.project, error.n, 'latest'), eventID: eventIdOf(error.project, error.n, 'latest'), groupID: issue.id, projectID: project.id, platform: python ? 'python' : 'javascript', type: error.message ? 'default' : 'error', title: issue.title, message: error.message ?? '', location: error.file, culprit: issue.culprit,
    dateCreated: stamp(time, error.n), dateReceived: stamp(time + 900), size: 4200, dist: dists[error.project]?.[age] ?? null, release: { version, shortVersion: version.split('@')[1] },
    tags: [{ key: 'environment', value: 'production' }, { key: 'level', value: 'error' }, { key: 'release', value: version }, { key: 'plan', value: error.n % 2 ? 'salon' : 'clinique' }, { key: 'user', value: `id:${3000 + error.n}` }],
    user: { id: String(3000 + error.n), email: null, username: null, ip_address: null, name: null, data: null }, contexts: { booking: secretContext }, sdk: { name: python ? 'sentry.python.django' : 'sentry.javascript.react', version: '10.27.0' }, context: {}, packages: {}, errors: [],
    metadata: issue.metadata, fingerprints: error.fingerprint ? [createHash('md5').update(error.fingerprint.join('')).digest('hex')] : [hex('sentry-hash', error.project, error.n).slice(0, 32)],
    groupingConfig: { id: 'newstyle:2023-01-11', enhancements: '' }, _meta: { entries: {}, message: null, user: null, contexts: null, tags: {} }, crashFile: null, nextEventID: null, previousEventID: eventIdOf(error.project, error.n, 'before'), occurrence: null, entries };
}
export function issueRow(error, now) {
  const project = projects.find(row => row.slug === error.project), id = String(66_0000_0000 + projects.indexOf(project) * 100_000 + error.n);
  const first = error.first ?? now - (120 - error.n % 90) * day, last = error.last ?? now - (1 + error.n % 60) * hour;
  const total = error.count ?? 3 + (error.n * 37) % 900;
  const title = error.message ?? `${error.type}: ${error.value}`;
  const row = { id, shortId: `${project.short}-${(error.n + 10).toString(36).toUpperCase()}`, title, culprit: error.file, permalink: `https://${org.slug}.sentry.example.test/issues/${id}/`, logger: null, level: 'error', type: error.message ? 'default' : 'error',
    status: error.status ?? 'unresolved', substatus: error.substatus ?? (error.status === 'resolved' ? null : 'ongoing'), statusDetails: error.statusDetails ?? {}, priority: error.priority ?? 'medium', isPublic: false, shareId: null, isBookmarked: false, isSubscribed: false, subscriptionDetails: null, hasSeen: true,
    project: { id: project.id, name: project.name, slug: project.slug, platform: project.platform }, metadata: { type: error.type, value: error.value, filename: error.file, function: error.name }, numComments: error.notes?.length ?? 0, assignedTo: error.owner ? assignee(error.owner) : null,
    firstSeen: stamp(first, error.n), lastSeen: stamp(last, error.n + 1), count: String(total), userCount: 1 + (error.n * 5) % 40, stats: { '24h': Array.from({ length: 24 }, (_, i) => [Math.floor((now - (24 - i) * hour) / 1000), error.hourly ?? 0]) }, annotations: [], issueType: 'error', issueCategory: 'error', platform: error.project === 'bookings-api' ? 'python' : 'javascript' };
  for (const key of error.missing ?? []) delete row[key];
  return row;
}
