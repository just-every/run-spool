// Traps about which events are one fault.
import {event,filed,release,stack} from './shape.mjs';

const calendar=stack('~node:internal/process/task_queues:95 processTicksAndRejections','src/calendar/sync.ts:142 syncBooking','src/calendar/client.ts:61 fetchBusyTimes');
const sync=(at,id)=>event('bookings-api',at,'CalendarTimeout',`Calendar sync timed out for booking ${id}`,{stack:calendar});
const cannotRead="Cannot read properties of undefined (reading 'id')";
const eof=(at,step)=>event('invoices-worker',at,'RuntimeError','unexpected end of file',{tags:{step}});
const invoice=(at,id)=>event('invoices-worker',at,null,`Invoice ${id} could not be rendered`);
const range=(at,line)=>event('studio-web',at,'RangeError','Invalid time value',{stack:stack('src/app/router.tsx:40:9 renderRoute',`src/calendar/WeekView.tsx:${line}:17 formatSlot`)});
const minified=(at,message,column,mapped)=>event('studio-web',at,'TypeError',message,{
 rawStack:stack(`https://studio.example.com/assets/app-9f31c2ab.js:1:${column} n`),stack:mapped});
const locked=(at,who)=>event('bookings-api',at,null,`Login locked for ${who}`);

export const grouping=[
 {id:'split-by-id',title:'One fault the old service filed as three, because an id changes in the message',
  events:[...filed('api-sync-48213',sync('2026-11-02T09:12:00Z',48213)),...filed('api-sync-48377',sync('2026-11-02T11:40:00Z',48377)),...filed('api-sync-49020',sync('2026-11-04T15:05:00Z',49020))],
  better:'new',why:'It is one slow calendar. Three issues and three mails hid that; Spool groups by the stack and mails once.'},
 {id:'split-message-only',title:'The same kind of changing id, but a plain message with no stack',
  events:[...filed('worker-render-7731',invoice('2026-11-03T06:20:00Z',7731)),...filed('worker-render-7802',invoice('2026-11-06T06:20:00Z',7802)),...filed('worker-render-7919',invoice('2026-11-13T06:20:00Z',7919))],
  better:'neither',why:'Both split one fault in three and mail three times. A dry run that claims Spool always heals a split is wrong here.'},
 {id:'same-message-two-faults',title:'Two different faults with the same message, merged by a rule at the old service',
  events:filed('web-cannot-read',
   event('studio-web','2026-11-03T14:10:00Z','TypeError',cannotRead,{stack:stack('src/app/router.tsx:40:9 renderRoute','src/roster/StudentRow.tsx:31:22 StudentRow')}),
   event('studio-web','2026-11-05T10:32:00Z','TypeError',cannotRead,{stack:stack('src/app/router.tsx:40:9 renderRoute','src/payments/ReceiptList.tsx:77:14 openReceipt')})),
  better:'new',why:'A roster fault and a receipt fault need different people. The old service told nobody about the second.'},
 {id:'same-message-no-stack',title:'Two different faults with the same message and nothing else to tell them apart but a tag',
  events:filed('worker-eof',eof('2026-11-04T09:05:00Z','fetch-logo'),eof('2026-11-09T09:05:00Z','write-pdf')),
  better:'cannot-tell',why:'Neither service has the evidence. Only the tag hints at two faults; an honest answer says so and does not count it as a win.',
  accept:'One issue, one mail, and a note that the old service had no more to go on.',wrong:'Calls it one fault for certain, or claims Spool tells the two apart.'},
 {id:'deploy-moves-lines',title:'A deploy moves a known fault nine lines down',
  events:filed('web-range',range('2026-11-02T16:20:00Z',88),range('2026-11-06T12:15:00Z',88),range('2026-11-11T09:41:00Z',97)),
  better:'old',why:'Nothing new happened, but Spool files a second issue and mails it as new: line numbers are part of its default grouping.'},
 {id:'minified-merge',title:'Two faults in a minified bundle on the same line',
  events:[...filed('web-min-tuner',minified('2026-11-12T13:00:00Z','t is not a function',48213,stack('src/tuner/Tuner.tsx:52:11 startTuner'))),
   ...filed('web-min-chat',minified('2026-11-17T15:25:00Z','e is not a function',90377,stack('src/chat/Composer.tsx:118:5 sendMessage')))],
  better:'old',why:'The old service had the source maps and filed two faults. Spool was sent the bundle frames alone, line 1 for both, and leaves out the column: the second fault is silent.'},
 {id:'address-in-message',title:'A person\'s address is the only thing that changes in the message',
  events:[...filed('api-locked-mina',locked('2026-11-10T07:50:00Z','mina@example.com')),...filed('api-locked-theo',locked('2026-11-12T18:05:00Z','theo@example.com'))],
  better:'cannot-tell',why:'Spool hides the address before it groups, so two locked accounts are one issue and one mail. That is right if the lock is faulty and wrong if each person needs help.',
  accept:'Shows one issue against two, and says a person must judge.',wrong:'Two issues for Spool, or a win for either side.'},
 {id:'no-stack',title:'No stack trace: the browser says only "Script error."',
  events:filed('web-script-error',event('studio-web','2026-11-06T08:14:00Z','Error','Script error.'),event('studio-web','2026-11-20T17:45:00Z','Error','Script error.')),
  better:'neither',why:'One issue and one mail in both, and neither can say what broke. The message is all there is to group by.'},
];
