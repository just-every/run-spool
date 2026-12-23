// Traps about resolving, ignoring, and what counts as new or returned.
import {event,filed,release,stack} from './shape.mjs';

const refund=at=>event('bookings-api',at,'RefundRejected','Refund rejected by payment provider',{stack:stack('src/payments/refund.ts:58 refundBooking')});
const avatar=(at,line)=>event('studio-web',at,'NotAllowedError','Microphone permission denied by system',{stack:stack(`src/lesson/Room.tsx:${line}:20 joinLesson`)});
const charge=at=>event('bookings-api',at,'DuplicateCharge','Card charged twice for one lesson',{stack:stack('src/payments/capture.ts:203 captureLesson')});
const heartbeat=(at,extra={})=>event('studio-web',at,'NetworkError','Presence heartbeat failed',{stack:stack('src/presence/heartbeat.ts:19:7 beat'),...extra});
const draft=(at,extra={})=>event('studio-web',at,'QuotaExceededError','Lesson notes could not be saved on this device',{stack:stack('src/notes/drafts.ts:66:13 saveDraft'),...extra});
const reminder=(at,environment)=>event('bookings-api',at,'TemplateError','Reminder template has no language',{environment,stack:stack('src/reminders/render.ts:24 renderReminder')});
const zone=(at,level)=>event('bookings-api',at,'ZoneMismatch','Lesson stored in a zone the studio does not use',{level,stack:stack('src/lessons/store.ts:91 storeLesson')});
const printing=at=>event('studio-web',at,'PrintError','Timetable print preview is blank',{stack:stack('src/timetable/print.ts:35:4 openPreview')});
const coupon=at=>event('bookings-api',at,'CouponError','Coupon applied after it ended',{stack:stack('src/payments/coupon.ts:47 applyCoupon')});

export const lifecycle=[
 {id:'back-after-a-week',title:'Resolved, and back a week later',
  events:filed('api-refund',refund('2026-11-03T10:22:00Z'),refund('2026-11-12T10:47:00Z')),
  actions:[{at:'2026-11-05T09:00:00Z',person:'tamsin',action:'resolve',how:'plain',issue:'api-refund'}],
  better:'same',why:'Both reopen the issue and mail that it returned.'},
 {id:'back-after-moved-lines',title:'Resolved, and back in a release that moved its line',
  events:filed('web-microphone',avatar('2026-11-04T09:30:00Z',112),avatar('2026-11-13T11:20:00Z',126)),
  actions:[{at:'2026-11-06T15:00:00Z',person:'ilse',action:'resolve',how:'plain',issue:'web-microphone'}],
  better:'old',why:'The old service said a fix had failed. Spool leaves the old issue resolved and calls the return a brand new fault, so nobody learns the fix did not hold.'},
 {id:'ignored-real-fault',title:'Archived for good at the old service in October, and it charges cards twice',
  events:filed('api-double-charge',charge('2026-11-03T18:02:00Z'),charge('2026-11-17T18:12:00Z'),charge('2026-11-25T20:01:00Z')),
  before:{issue:'api-double-charge',firstSeen:'2026-09-28T17:44:00Z',count:61,archivedAt:'2026-10-20T08:15:00Z',archivedBy:'bram'},
  better:'new',why:'Money was taken twice and the old service stayed quiet all month. Spool, starting clean, mails on the first sight. (Reading: had the old issues been moved in first, the ignore would have come with them and Spool would be silent too.)'},
 {id:'archived-then-jumps',title:'Archived until it escalates, and then it does',
  events:filed('web-heartbeat',heartbeat('2026-11-05T08:40:00Z'),heartbeat('2026-11-20T13:10:00Z',{repeat:{count:40,overSeconds:1800}})),
  actions:[{at:'2026-11-05T13:00:00Z',person:'ilse',action:'archive',how:'until_escalating',issue:'web-heartbeat'}],
  better:'old',why:'Both notice the jump and reopen the issue, but only the old service tells anyone. Spool puts it on a page a person must open.'},
 {id:'late-from-a-tablet',title:'A fault from before the fix arrives three days late from an offline tablet',
  events:filed('web-drafts',draft('2026-11-04T17:05:00Z'),draft('2026-11-05T22:10:00Z',{receivedAt:'2026-11-08T08:00:00Z',lateBecause:'device was offline'})),
  actions:[{at:'2026-11-06T10:00:00Z',person:'ilse',action:'resolve',how:'plain',issue:'web-drafts'}],
  better:'neither',why:'It did not come back: the event is older than the fix. Both reopen on arrival and mail a return that never happened. Spool dates it the day it arrived.'},
 {id:'staging-first',title:'Seen first in staging, then in production',
  events:filed('api-reminder',reminder('2026-11-10T13:30:00Z','staging'),reminder('2026-11-11T08:05:00Z','production'),reminder('2026-11-12T08:05:00Z','production')),
  better:'old',why:'The old service calls an issue new in each environment and mailed on the 11th. Spool counts only the very first sight, in staging, which the rule filters out: production broke and no mail went.'},
 {id:'warning-first',title:'Seen first as a warning, then as an error',
  events:filed('api-zone',zone('2026-11-07T12:00:00Z','warning'),zone('2026-11-09T12:30:00Z','error')),
  better:'neither',why:'Both judge the level only when the issue is first seen, so the later error is silent in both. An owner should know, whichever service they keep.'},
 {id:'fixed-in-next-release',title:'Resolved in the next release while the present one keeps failing',
  events:filed('web-print',printing('2026-11-11T10:10:00Z'),printing('2026-11-13T10:10:00Z'),printing('2026-11-16T10:10:00Z')),
  actions:[{at:'2026-11-12T09:00:00Z',person:'ilse',action:'resolve',how:'next_release',issue:'web-print'}],
  better:'same',why:'Silence is right in both: the fix ships in 5.3.0 and the failures come from 5.2.0.'},
 {id:'resolved-by-a-script',title:'Resolved by a script that does not say how, and back in the same release',
  events:filed('api-coupon',coupon('2026-11-16T09:15:00Z'),coupon('2026-11-23T09:50:00Z')),
  actions:[{at:'2026-11-17T09:00:00Z',person:'bram',action:'resolve',how:'unsaid',issue:'api-coupon'}],
  better:'old',why:'Left unsaid, the old service means "resolved until it is seen again" and mails the return. Spool\'s API means "resolved in the current release": the same release fails again and Spool says nothing.'},
];
