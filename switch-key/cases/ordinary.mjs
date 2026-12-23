// Ordinary faults on ordinary days: seen, mailed once, filed as one issue.
import {event,filed,stack} from './shape.mjs';

const plain=(id,title,project,type,message,frames,times,extra={},verdict)=>({id,title,ordinary:true,
 events:filed(id,...times.map(at=>event(project,at,type,message,{...frames.length?{stack:stack(...frames)}:{},...extra}))),
 better:'same',why:'One issue and one mail to the same people in both.',...verdict});

export const ordinary=[
 plain('ordinary-01','Photo upload fails','studio-web','UploadError','Photo is larger than allowed',['src/profile/photo.ts:40:12 uploadPhoto'],['2026-11-02T10:05:00Z']),
 plain('ordinary-02','Address lookup fails','bookings-api','LookupError','Address service gave no answer',['src/address/lookup.ts:22 lookup'],['2026-11-04T12:44:00Z']),
 plain('ordinary-03','A studio logo is unreadable','invoices-worker','ImageError','Logo is not a picture',['invoices/logo.py:18 read_logo'],['2026-11-05T14:02:00Z']),
 plain('ordinary-04','A payment method is refused','bookings-api','CardDeclined','Card declined on renewal',['src/billing/renew.ts:64 renewPlan'],['2026-11-06T07:31:00Z','2026-11-27T07:31:00Z']),
 plain('ordinary-05','Metronome will not start','studio-web','AudioError','Audio device is busy',['src/metronome/start.ts:16:5 start'],['2026-11-09T15:55:00Z']),
 plain('ordinary-06','A note that a nightly clean-up ran','bookings-api',null,'Old holds cleared',[],['2026-11-10T03:00:00Z'],{level:'info'},{why:'Information, not an error: both file it and neither mails.'}),
 plain('ordinary-07','A price has too many decimals','bookings-api','PriceError','Price has three decimals',['src/prices/parse.ts:33 parsePrice'],['2026-11-11T16:20:00Z']),
 plain('ordinary-08','An error from a build that forgot its release','invoices-worker','KeyError','studio_id',['invoices/load.py:27 load_studio'],['2026-11-12T12:10:00Z'],{release:null}),
 plain('ordinary-09','Chat attachment fails','studio-web','AttachmentError','Attachment type is not allowed',['src/chat/attach.ts:51:9 attach'],['2026-11-17T12:22:00Z']),
 plain('ordinary-10','Export to spreadsheet fails','studio-web','SheetError','Sheet name is too long',['src/reports/sheet.ts:88:15 writeSheet'],['2026-11-19T13:37:00Z']),
 plain('ordinary-11','Number format fails','invoices-worker','ValueError','Amount has two signs',['invoices/amount.py:12 parse_amount'],['2026-11-20T11:11:00Z']),
 plain('ordinary-12','A lesson has no room','bookings-api','RoomError','Lesson has no room',['src/rooms/assign.ts:75 assignRoom'],['2026-11-23T14:45:00Z']),
 plain('ordinary-13','Share link is refused','studio-web','ShareError','Share link has no student',['src/share/link.ts:19:3 openShare'],['2026-11-25T16:05:00Z']),
 plain('ordinary-14','Text message provider refuses','bookings-api','SmsRefused','Number cannot receive texts',['src/reminders/text.ts:58 sendText'],['2026-11-27T10:18:00Z','2026-11-30T10:18:00Z']),
];
