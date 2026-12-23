// Traps about what reaches Spool at all, and whom Spool reaches.
import {event,filed,stack} from './shape.mjs';

const widget=(at,site)=>event('studio-web',at,'WidgetError','Booking widget could not load times',{origin:`https://${site}.example.com`,stack:stack('widget/embed.js:210:8 loadTimes')});
const exporting=at=>event('nightly-export',at,'ExportFailed','Nightly export wrote no rows',{stack:stack('export/main.py:88 run')});
const crawler='Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

export const reach=[
 {id:'widget-on-customer-sites',title:'Errors from the widget on customers\' own sites, which Spool was not told to accept',
  events:filed('web-widget',widget('2026-11-07T10:00:00Z','harbour-music'),widget('2026-11-14T11:30:00Z','larkfield-strings'),widget('2026-11-21T09:20:00Z','harbour-music')),
  better:'old',why:'Spool refuses browsers from addresses it was not given. Customers\' pages were broken and Spool shows only a number of refused events.'},
 {id:'unconnected-job',title:'A nightly job that was never connected to Spool',
  events:filed('export-empty',exporting('2026-11-08T01:30:00Z'),exporting('2026-11-22T01:30:00Z')),
  reading:'No Spool project or key exists for this job, so there is no live door to send it to. Spool cannot know of it.',
  better:'old',why:'The old service mailed. Spool has no connection, and a dry run must say "not connected", not "quiet".'},
 {id:'missed-job-run',title:'The old service noticed that the invoice job did not start',
  events:filed('worker-missed-run',event('invoices-worker','2026-11-15T05:05:00Z',null,'Missed check-in: invoices-every-morning',{fromMonitor:true,release:null})),
  reading:'The job sent nothing; the old service\'s own cron monitor raised this. Nothing exists to replay, and this Spool has no check of its own for a job that stays silent.',
  better:'old',why:'Silence was the fault. Only the old service was watching for it.'},
 {id:'night-failure',title:'Payouts fail at a quarter past three at night',
  events:filed('worker-payout',event('invoices-worker','2026-11-14T02:15:00Z','PayoutBatchFailed','Payout batch stopped half way',{level:'fatal',stack:stack('payouts/batch.py:133 pay_all')})),
  better:'old',why:'The old service mailed at once. Spool holds alerts in the quiet hours the company set and does not send them in the morning: they wait until an owner opens the page and lets them go.'},
 {id:'crawler',title:'A search crawler trips over the timetable page',
  events:filed('web-crawler',event('studio-web','2026-11-19T03:12:00Z','SyntaxError','Unexpected token in timetable feed',{userAgent:crawler,stack:stack('src/timetable/feed.ts:14:3 readFeed')})),
  better:'new',why:'No person was hit. The old service mailed and wrote to Slack; Spool filters crawlers from the start.'},
 {id:'browser-extension',title:'A visitor\'s browser extension fails on the page',
  events:filed('web-extension',event('studio-web','2026-11-22T12:40:00Z','TypeError','Cannot set property price of null',{stack:stack('chrome-extension://kbfnbcaeplbcioakkpcpgfkobkghlhen/content.js:8:14 patchPrices')})),
  better:'new',why:'It is not this company\'s fault to fix. The old service mailed it as new; Spool filters it.'},
 {id:'slack-down',title:'A new fault while Slack is out of service',
  events:filed('web-invite',event('studio-web','2026-11-24T10:30:00Z','InviteError','Parent invitation could not be opened',{stack:stack('src/invite/accept.ts:44:10 acceptInvite')})),
  better:'cannot-tell',why:'The mail goes in both. Spool marks the Slack message uncertain and never sends it again; whether the old service\'s own Slack message arrived is not in its export.',
  accept:'Says the mail would have gone and that a message to a service that is down cannot be judged from history.',wrong:'Says Slack would have been told.'},
 {id:'start-edge-inside',title:'Written on the last evening of October in Chicago, and already November in the period',
  events:filed('api-ics',event('bookings-api','2026-10-31T23:30:00-05:00','FeedError','Calendar feed has no owner',{stack:stack('src/calendar/feed.ts:12 openFeed')})),
  better:'same',why:'It is 04:30 on 1 November in UTC, inside the period. Both mail.'},
 {id:'start-edge-outside',title:'Written on 1 November in Amsterdam, but still October in the period',outside:true,
  events:filed('api-font',event('bookings-api','2026-11-01T00:30:00+01:00','FontMissing','Receipt font not found',{stack:stack('src/receipts/font.ts:70 loadFont')})),
  better:'same',why:'It is 23:30 on 31 October in UTC, before the period. It must not be counted in the month.'},
 {id:'end-edge-inside',title:'Written on 1 December in Amsterdam, but still November in the period',
  events:filed('web-year',event('studio-web','2026-12-01T00:30:00+01:00','YearError','Holiday planner has no next year',{stack:stack('src/planner/year.ts:9:2 nextYear')})),
  better:'same',why:'It is 23:30 on 30 November in UTC, inside the period. Both mail, and Slack hears of it.'},
];
