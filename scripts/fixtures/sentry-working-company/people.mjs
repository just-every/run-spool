/** Invented people, teams and dates of Tidewren Works. Every address is under example.test. */
export const org = { id: '4507001', slug: 'tidewren', name: 'Tidewren Works', region: 'us' };
export const day = 86400_000, hour = 3600_000;
/** The morning of the move. Everything else is measured from it. */
export const defaultNow = Date.parse('2026-12-21T09:00:00Z');
const zones = [['Z', 0], ['+05:30', 330], ['-08:00', -480], ['+13:00', 780]];
/** Sentry answers in UTC; rows that came through older clients carry an offset. */
export function stamp(time, zone = 0) {
  const [suffix, minutes] = zones[zone % zones.length];
  return new Date(time + minutes * 60_000).toISOString().replace(/\.\d{3}Z$/, '') + suffix;
}
const person = (n, name, email, orgRole, teams, extra = {}) => ({ n, name, email, orgRole, teams, ...extra });
export const people = [
  person(1, 'Maëlle Okoro-Lind', 'maelle@tidewren.example.test', 'owner', ['platform']),
  person(2, 'Tomasz Brzęk', 'tomasz@tidewren.example.test', 'admin', ['web', 'platform']),
  person(3, 'Ngaio Petrov', 'ngaio@tidewren.example.test', 'member', ['web']),
  person(4, '沈 若琳', 'ruolin@tidewren.example.test', 'member', ['mobile']),
  person(5, 'Idris Falk', 'idris@tidewren.example.test', 'member', ['api']),
  person(6, 'Sunniva Abara', 'sunniva@tidewren.example.test', 'member', ['api', 'platform']),
  person(7, 'Left Last Spring', 'former@tidewren.example.test', 'member', ['web'], { suspended: true }),
  person(8, '', 'new.starter@tidewren.example.test', 'member', ['mobile'], { pending: true }),
];
export const teams = [
  { id: '9101', slug: 'web', name: 'Web', projects: ['bookings-web'] },
  { id: '9102', slug: 'api', name: 'API', projects: ['bookings-api'] },
  { id: '9103', slug: 'mobile', name: 'Mobile 移动', projects: ['bookings-mobile'] },
  { id: '9104', slug: 'platform', name: 'Platform', projects: ['bookings-web', 'bookings-api', 'bookings-mobile'] },
];
export const projects = [
  { id: '4507101', slug: 'bookings-web', name: 'Bookings web', platform: 'javascript-react', short: 'BOOKINGS-WEB' },
  { id: '4507102', slug: 'bookings-api', name: 'Bookings API', platform: 'python-django', short: 'BOOKINGS-API' },
  { id: '4507103', slug: 'bookings-mobile', name: 'Bookings app – réservations', platform: 'react-native', short: 'BOOKINGS-MOBILE' },
];
export const memberRow = (row, now) => ({
  id: String(8200 + row.n), email: row.email, name: row.name || row.email, orgRole: row.orgRole, pending: !!row.pending, expired: false,
  dateCreated: stamp(now - (900 - row.n * 40) * day), flags: { 'sso:linked': false, 'sso:invalid': false }, inviteStatus: 'approved', inviterName: null,
  user: row.pending ? null : { id: String(7100 + row.n), name: row.name, username: row.email, email: row.email, isActive: true, isSuspended: !!row.suspended,
    isManaged: false, emails: [{ id: String(row.n), email: row.email, is_verified: true }] },
});
export function assignee(ref) {
  if (ref.startsWith('#')) { const team = teams.find(row => row.slug === ref.slice(1)); return { type: 'team', id: team.id, name: team.slug }; }
  const row = people.find(one => one.email.startsWith(ref + '@'));
  return { type: 'user', id: String(7100 + row.n), name: row.name, email: row.email };
}
