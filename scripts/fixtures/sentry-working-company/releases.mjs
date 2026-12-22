import { day, stamp } from './people.mjs';
/** Two releases a fortnight per project; `today` ships during the move. The bundle name changes with every web build. */
export const releases = {
  'bookings-web': { old: 'bookings-web@4.17.0', current: 'bookings-web@4.18.0', today: 'bookings-web@4.19.0' },
  'bookings-api': { old: 'bookings-api@2026.12.1', current: 'bookings-api@2026.12.2', today: 'bookings-api@2026.12.3' },
  'bookings-mobile': { old: 'works.tidewren.bookings@8.2.0+820', current: 'works.tidewren.bookings@8.3.0+830', today: 'works.tidewren.bookings@8.4.0+840' },
};
export const dists = { 'bookings-web': null, 'bookings-api': null, 'bookings-mobile': { old: '820', current: '830', today: '840' } };
export const bundles = {
  'bookings-web': { old: 'https://book.tidewren.example.test/assets/main-3fa81c02.js', current: 'https://book.tidewren.example.test/assets/main-9bd04e71.js', today: 'https://book.tidewren.example.test/assets/main-c75e20af.js' },
  'bookings-mobile': { old: 'app:///main.jsbundle', current: 'app:///main.jsbundle', today: 'app:///main.jsbundle' },
};
export const debugIds = { old: '5b1c7c1e-0f3a-4f0d-9a51-0d6ff0a10001', current: '5b1c7c1e-0f3a-4f0d-9a51-0d6ff0a10002', today: '5b1c7c1e-0f3a-4f0d-9a51-0d6ff0a10003' };
export const releaseRows = now => Object.entries(releases).flatMap(([project, names], p) => ['old', 'current', 'today'].map((age, i) => ({
  version: names[age], shortVersion: names[age].split('@')[1], status: 'open', dateCreated: stamp(now - [28, 14, 0][i] * day - (p + 1) * 600_000, i), dateReleased: age === 'today' ? null : stamp(now - [28, 14][i] * day),
  commitCount: age === 'today' ? 0 : 6 + i, deployCount: age === 'today' ? 0 : 1, authors: [], newGroups: age === 'today' ? 0 : 3, ref: null, url: null, data: {}, projects: [{ slug: project, name: project }],
})));
