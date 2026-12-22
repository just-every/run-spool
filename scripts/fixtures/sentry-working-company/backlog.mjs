import { day, hour, stamp } from './people.mjs';
import { define } from './errors.mjs';
import { releases } from './releases.mjs';

/** 300 unresolved issues of which 25 matter, what was archived and resolved,
 * and the awkward rows a real account has. Numbers below 1000 are backlog. */
export function backlog(now) {
  const rows = [], add = (project, n, extra) => { const row = define(project, n, extra); rows.push(row); return row; };
  const open = { 'bookings-web': 120, 'bookings-api': 100, 'bookings-mobile': 80 };
  const owners = { 'bookings-web': ['ngaio', 'tomasz', '#web'], 'bookings-api': ['idris', 'sunniva', '#api'], 'bookings-mobile': ['ruolin', '#mobile'] };
  for (const [project, total] of Object.entries(open)) for (let n = 0; n < total; n++) {
    const matters = n % 12 === 0 && n < 108;
    add(project, n, { ...matters ? { priority: 'high', owner: owners[project][(n / 12) % owners[project].length] } : {} });
  }
  // 9 + 9 + 7 rows matter: assigned, high priority, being worked on today.
  const web = n => rows.find(row => row.project === 'bookings-web' && row.n === n), api = n => rows.find(row => row.project === 'bookings-api' && row.n === n), app = n => rows.find(row => row.project === 'bookings-mobile' && row.n === n);
  Object.assign(web(0), { notes: ['Only salons with a second calendar. Ngaio is on it, fix goes out in 4.19.', 'Käthe rang again – please tell her when it ships.'] });
  Object.assign(api(0), { cause: { type: 'OperationalError', value: 'could not serialize access due to concurrent update' }, notes: ['Safe to retry. Do not page for this one.'] });
  Object.assign(api(12), { fingerprint: ['card-declined', 'gateway'] });
  Object.assign(app(5), { message: 'Offline queue gave up after five tries' });
  Object.assign(web(7), { large: true });
  for (const row of [web(31), api(31), app(31)]) row.noEvent = true; // Sentry no longer holds an event for these.
  Object.assign(web(44), { missing: ['userCount', 'culprit', 'metadata'] });
  const archived = [
    { substatus: 'archived_forever' }, { substatus: 'archived_until_escalating', hourly: 4 },
    { substatus: 'archived_until_condition_met', statusDetails: { ignoreUntil: stamp(now + 2 * day) } },
    { substatus: 'archived_until_condition_met', statusDetails: { ignoreCount: 5, ignoreWindow: null, ignoreUserCount: null, ignoreUserWindow: null } },
  ];
  const resolved = project => [{ statusDetails: { inRelease: releases[project].current } }, { statusDetails: {} }, { statusDetails: { inNextRelease: true } }];
  for (const project of Object.keys(open)) {
    for (let i = 0; i < 8; i++) add(project, 200 + i, { status: 'ignored', ...archived[i % 4], last: now - (i + 2) * hour });
    for (let i = 0; i < 10; i++) add(project, 300 + i, { status: 'resolved', ...resolved(project)[i % 3], last: now - (i + 3) * day });
  }
  add('bookings-web', 400, { status: 'resolved', statusDetails: {}, first: now - 402 * day, last: now - 371 * day, age: 'old', count: 1874,
    value: 'Cannot read properties of undefined (reading \'advent\')', type: 'TypeError', name: 'openAdventCalendar', text: 'return door.advent.price;',
    notes: ['Same thing every December: the advent voucher has no price until someone sets it in Staff → Vouchers. Fixed by filling in the price, no release needed.'] });
  return rows;
}
/** Errors nobody has seen before. The first is one line away from a known one. */
export const fresh = {
  web: { ...define('bookings-web', 600), file: define('bookings-web', 0).file, name: define('bookings-web', 0).name, line: 140, text: 'return deposit.amount.toFixed(2);', type: 'TypeError', value: 'Cannot read properties of undefined (reading \'amount\')' },
  api: define('bookings-api', 601), mobile: define('bookings-mobile', 602),
};
