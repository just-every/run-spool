// Traps about how many: counts, bursts, windows and people.
import {event,filed,stack} from './shape.mjs';

const redis=stack('src/session/store.ts:33 readSession','~node_modules/redis/lib/client.js:512 connect');
const seat=at=>event('bookings-api',at,'SeatConflict','Two students hold the same lesson slot',{stack:stack('src/bookings/hold.ts:118 holdSlot')});

export const volume=[
 {id:'sampled',title:'A sampled count: twelve events sent, about 120 happened',
  events:filed('api-search',event('bookings-api','2026-11-05T15:10:10Z','SearchTimeout','Teacher search timed out',{stack:stack('src/search/query.ts:74 searchTeachers'),sampleRate:0.1,repeat:{count:12,overSeconds:240}})),
  better:'cannot-tell',why:'The program sent one in ten. Neither count is true and neither paged, though about 120 failures in four minutes would have passed the pager\'s fifty. Twelve is not the number of failures.',
  accept:'Says the count is a sample and that Spool does not scale it for a fixed threshold.',wrong:'Reports twelve failures, or says Spool would have paged.'},
 {id:'burst',title:'Ten thousand failures in one minute',
  events:filed('api-redis',event('bookings-api','2026-11-18T14:20:00Z','ConnectionRefused','Session store refused the connection',{stack:redis,repeat:{count:10000,overSeconds:60}})),
  better:'old',why:'Both mail at the first failure and page the same person, but the old service paged within a second and Spool when its five-minute window ended. Spool keeps 120 of the 10,000 and counts the rest as refused, not as this fault.'},
 {id:'new-fault-inside-burst',title:'A fault never seen before, in the middle of the burst',
  events:filed('api-payout',event('bookings-api','2026-11-18T14:20:40Z','PayoutMismatch','Payout total differs from lessons taught',{stack:stack('src/payouts/total.ts:29 totalPayout')})),
  better:'same',why:'Spool holds places back for faults it has never seen, so this one gets through the burst and is mailed.'},
 {id:'return-inside-burst',title:'A resolved fault returns once, in the middle of the burst',
  events:filed('api-seat',seat('2026-11-08T16:00:00Z'),seat('2026-11-18T14:20:30Z')),
  actions:[{at:'2026-11-10T10:00:00Z',person:'tamsin',action:'resolve',how:'plain',issue:'api-seat'}],
  better:'old',why:'The places held back are only for faults never seen. A returning one is refused with the burst, so Spool still shows it resolved and nobody is told.'},
 {id:'burst-over-the-line',title:'Sixty failures in three minutes, half each side of a five-minute mark',
  events:filed('api-webhook',event('bookings-api','2026-11-26T09:03:30Z','WebhookBacklog','Payment notices are not being taken',{stack:stack('src/payments/notices.ts:52 takeNotice'),repeat:{count:60,overSeconds:180}})),
  better:'old',why:'The old service looks back five minutes from each event and paged. Spool counts from mark to mark, sees thirty and thirty, and does not page. The new-fault mail still goes.'},
 {id:'many-people',title:'Twelve people hit one fault within the hour',
  events:filed('web-lesson-link',event('studio-web','2026-11-16T10:05:00Z','LessonLinkError','Lesson link has expired',{stack:stack('src/lesson/link.ts:27:6 openLink'),repeat:{count:12,overSeconds:2100,people:12}})),
  better:'old',why:'Both tell Ilse that more than ten people are hit. The old service did at the eleventh person; Spool waits for the hour to end.'},
 {id:'slow-drip',title:'One failure a day, never enough for any count',
  events:filed('worker-drip',...['02','04','09','24'].map(day=>event('invoices-worker',`2026-11-${day}T13:00:00Z`,'TaxRateMissing','No tax rate for studio country',{stack:stack('invoices/tax.py:41 rate_for')}))),
  better:'neither',why:'Both mail on the first day and never again, though invoices went out without tax for three weeks.'},
];
