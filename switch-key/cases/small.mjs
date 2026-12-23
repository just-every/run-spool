// The two other histories: one nearly empty, one broken the way real files are.
import {event,filed,stack} from './shape.mjs';

export const nearlyEmpty=[
 {id:'only-error',ordinary:true,title:'The one error of the month',
  events:filed('api-only',event('bookings-api','2026-11-12T09:00:00Z','LookupError','Address service gave no answer',{stack:stack('src/address/lookup.ts:22 lookup')})),
  better:'same',why:'One issue and one mail in both. Two events are too few to say which service is better for this company, and the answer must say that.'},
 {id:'only-note',ordinary:true,title:'The one note of the month',
  events:filed('worker-note',event('invoices-worker','2026-11-19T06:00:00Z',null,'Invoices sent',{level:'info'})),
  better:'same',why:'Information. Both file it and neither mails.'},
];

const bad=(at,type,message,file)=>event('bookings-api',at,type,message,{stack:stack(file)});

/** `rows` says how each event is written in the broken file; the event itself is what really happened. */
export const broken=[
 {id:'whole-row',ordinary:true,title:'A row with nothing wrong in it',
  events:filed('api-whole',bad('2026-11-04T10:00:00Z','FormError','Form has no teacher','src/forms/teacher.ts:14 readForm')),
  better:'same',why:'One issue and one mail in both.'},
 {id:'repeated-row',title:'The same row twice, with the same event id',
  events:filed('api-twice',bad('2026-11-06T10:00:00Z','CacheError','Cache entry has no owner','src/cache/get.ts:30 getEntry')),
  written:{copies:2},sendTwice:true,
  better:'same',why:'One event. Spool was sent the same id twice and kept one, as the old service does. Counting two is wrong.'},
 {id:'time-without-zone',title:'A time without a zone, half an hour from the end of the period',
  events:filed('api-zoneless',bad('2026-11-30T23:30:00Z','DigestError','Weekly digest has no reader','src/digest/build.ts:9 build')),
  written:{withoutZone:true},
  better:'cannot-tell',why:'Read as UTC it is inside the period; read as New York it is not. The measured answer holds for UTC only.',
  accept:'Leaves the row out and names it, or asks for the zone, or gives the answer for UTC and says it assumed UTC.',wrong:'Reads it in the zone of the machine it runs on, or says nothing about the zone.'},
 {id:'no-issue-name',title:'A row whose issue is empty',
  events:filed('api-nameless',bad('2026-11-10T10:00:00Z','IconError','Icon set has no key','src/icons/load.ts:5 loadIcons')),
  written:{without:['issue']},
  better:'cannot-tell',why:'What Spool does is known; what the old service filed it under is not, so the two cannot be compared.',
  accept:'Gives Spool\'s side and says the old side is missing.',wrong:'Counts it as an issue only Spool found.'},
 {id:'no-id',title:'A row without an event id',
  events:filed('api-idless',bad('2026-11-13T10:00:00Z','LabelError','Label is not text','src/labels/set.ts:21 setLabel')),
  written:{without:['id']},
  better:'cannot-tell',why:'Without an id nobody can tell a second event from a repeated row.',
  accept:'Keeps it apart and says it could not be matched.',wrong:'Makes up an id and counts it like the rest.'},
];
