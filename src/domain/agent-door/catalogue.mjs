// One catalogue for production registration, discovery, docs and conformance.
const str={type:'string',minLength:1,maxLength:200};
const text={type:'string',maxLength:4000};
// Repair text fields hold less than the wide schema admits (their native route and column caps). The door refuses an over-cap value in classify, naming field and limit, before any native call; the field description says the cap up front.
const bounded=(limit,hint)=>({...text,description:`Up to ${limit} characters${hint??''}.`});
// Native cursors encode the query signature, ordering keys and record ID.
const cursor={type:'string',minLength:1,maxLength:1024};
const num={type:'integer',minimum:0};
const bool={type:'boolean'};
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const fields=(properties,required)=>object({project:str,...properties},required??['project',...Object.keys(properties)]);
// The native proposal check reports the exact missing stack before admission.
const variant=object({stack:{...text,description:'Required. JSON.stringify of events[i].event.frames from spool.packets.read. Events after the first carry frames only with detail full.'},release:str,route:text},['release','route']);
const proposal={kind:{enum:['split','merge','rule']},source:str,revision:num,events:{type:'array',items:str,minItems:1,maxItems:200},target:str,targetRevision:num,policyRevision:num,rationale:text,variants:{type:'array',items:variant,minItems:1,maxItems:20},window:object({start:num,end:num}),policy:{type:'object'}};
// The syntax lives in src/domain/grouping/rules.ts.
const groupingRules=object({version:{const:1},
 fingerprint:{type:'string',maxLength:1000,description:'One rule per line, first match wins: error.type:PaymentError error.value:"Order * was declined" -> payment-declined. Matchers: error.type, error.value, message, level, logger, sdk.name, family, tags.KEY; only * is a wildcard. Empty for none.'},
 stack:{type:'string',maxLength:1000,description:'One rule per line, such as stack.abs_path:*/vendor/* -app. Matchers: stack.abs_path, stack.module, stack.package, stack.function, family. Empty for none.'}});
const grants={type:'array',items:object({project:str,role:{enum:['maintainer','member','read-only']}}),maxItems:100};
const newRule={name:str,enabled:bool,channel:{enum:['mail','webhook'],description:'webhook for Oncall, Slack and webhook destinations.'},destination:str,kinds:{type:'array',items:{enum:['new_issue','regression','reactivation','spike']},description:'new_issue is a first occurrence, regression a return after it was resolved, reactivation a return after it was ignored, spike a burst of one error.'},windowMs:{...num,description:'Spike window in milliseconds, in whole minutes. Send 300000 when unsure.'},threshold:{...num,description:'Spike count, 2 to 10000. Other kinds ignore it.'}};
const rule={...newRule,revision:num};
const config={...object({
 minUsers:{type:'integer',minimum:2,maximum:1000,description:'New, returned and reactivated errors wait until this many different people are hit within 24 hours. Needs events that name their user.'},
 environment:str,level:{enum:['debug','info','log','warning','error','fatal'],description:'Only events at least this severe.'},
},[]),description:'Optional conditions, sent whole. Leave it out to keep the conditions the rule has.'};
const uuid={type:'string',pattern:'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'};
const eventId={...uuid,description:'Exact lowercase UUIDv4 from an accepted native SDK capture. This lookup hint grants no authority and proves no billing outcome.'};
const label={type:['string','null'],maxLength:200};
const issueId={type:'string',pattern:'^[a-f0-9]{64}$'};
const shortIdSource='^[A-Za-z0-9][A-Za-z0-9_-]*-[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{1,13}$';
// The rules live in eventQuery (src/domain/investigation/query.ts).
const eventSearch={...text,description:'Space-separated terms that must all match one event. Plain words search type, message and stack. Fields: after: and before: (ISO receipt time, before is exclusive), release: (or release:latest), environment:, message:, error.type:, error.value:, function:, stack:, priority:. Quote values with spaces. Any other key:value matches a custom tag, so a misspelled field finds nothing.'};
// An issue named by its full id or by the short id people quote, such as CHECKOUT-1A.
const issueName={...str,description:'Full id or short id.'};
const receiptTime=hint=>({...num,maximum:Number.MAX_SAFE_INTEGER,description:hint+' receipt time in Unix milliseconds.'});
// The door writes these beside each time it can date (readable-times.ts), so none is required.
const dated=(properties,...times)=>object({...properties,...Object.fromEntries(times.map(name=>[name+'_iso',{type:'string',description:`ISO time of ${name}, in UTC.`}]))},Object.keys(properties));
const issueState={enum:['open','acknowledged','resolved','suppressed']};
const regression={anyOf:[object({release:label,build:label}),{type:'null'}]};
export const occurrenceResult=dated({
 eventId,occurrence:{anyOf:[uuid,{const:'legacy'}]},received:num,release:label,build:label,
 issue:object({id:issueId,url:text,state:issueState,
  resolution_mode:{enum:['plain','current','next','named',null]},resolution_release:label,
  regression}),
},'received');
// Keep the original single-issue read. A window covers one release, optionally
// one issue in it, or every release at once when neither is supplied.
const impactSort={enum:['affectedUsers','occurrences']};
const impactLimit={type:'integer',minimum:1,maximum:25};
const issueStatus={enum:['all',...issueState.enum]};
const affectedInput={
 ...fields({
  issue:{...str,description:'Full id or short id. Alone it counts all retained history. In a window it needs release. Omit to rank all matching issues in the window.'},
  release:{...str,description:'Exact capture release across builds. Supply with from and to. Omit to count people once across every release in the window.'},
  from:receiptTime('Inclusive'),
  to:receiptTime('Exclusive'),
  status:issueStatus,sort:impactSort,limit:impactLimit,cursor,
 },['project']),
 oneOf:[
  {required:['issue'],maxProperties:2},
  {required:['release','from','to'],properties:{issue:{anyOf:[issueId,{type:'string',pattern:shortIdSource}]}}},
  {required:['from','to'],not:{anyOf:[{required:['release']},{required:['issue']}]}},
 ],
};
const affectedCounts={events:num,affectedUsers:{type:['integer','null'],minimum:1},unattributed:num};
const impactCounts={...affectedCounts,historicalEvents:num};
export const affectedResult={type:'object',oneOf:[
 object({version:{const:1},...affectedCounts,reason:text,definition:text}),
 object({
  version:{const:2},scope:dated({project:str,release:label,from:num,to:num,issue:{anyOf:[issueId,{type:'null'}]},status:issueStatus},'from','to'),
  sort:impactSort,limit:impactLimit,next:{anyOf:[cursor,{type:'null'}]},
  totals:object({issues:num,...impactCounts}),
  issues:{type:'array',maxItems:25,items:dated({
   id:issueId,url:text,state:issueState,priority:{enum:['low','medium','high']},activeRegression:regression,
   ...impactCounts,firstReceived:num,lastReceived:num,
  },'firstReceived','lastReceived')},
  coverage:dated({releaseRegistered:{type:['boolean','null']},projectEventsWithoutRelease:num,projectRemovalCutoff:{anyOf:[num,{type:'null'}]},
   retentionMayOverlap:bool,events:text,affectedUsers:text,current:text},'projectRemovalCutoff'),
 }),
]};
const keyDigest={type:'string',pattern:'^[0-9a-f]{64}$',description:'SHA-256 of a random 32-byte key written as lowercase hex text. Keep the key itself in private configuration.'};
// The rules live in readHistory (src/domain/dry-run/history.ts).
const moment={type:['string','integer'],description:'ISO 8601 with its zone, such as 2026-03-01T00:00:00+10:00, or Unix milliseconds.'};
const oldFrame=object({file:{...text,description:'Path or address of the source file.'},line:num,column:num,function:str,inApp:{...bool,description:'false for library code.'}},['file','line']);
const oldEvent=object({id:{...str,description:'The event\'s own id. Spool keeps an id once, so a row an export repeats does not count twice. Leave it out when you give times.'},at:{...moment,description:'When the old service received it, which is the time Spool goes by (dateReceived in Sentry). '+moment.description},times:{type:'integer',minimum:1,maximum:1000000,description:'How often this same event happened from at until until, spread evenly. Only with times you know: leave it out and the case is judged as a sample.'},until:{...moment,description:'When the last of times happened. Defaults to at.'},people:{...num,description:'How many different people those times hit.'},sampleRate:{type:'number',exclusiveMinimum:0,maximum:1,description:'The share of its events the app sent, when it sent only some: 0.1 for one in ten.'},type:{...str,description:'Error type, such as TypeError. Leave it out for a plain message.'},message:text,frames:{type:'array',items:oldFrame,maxItems:100,description:'Throwing line first.'},causes:{type:'array',maxItems:10,items:object({type:str,message:text,frames:{type:'array',items:oldFrame,maxItems:100}},['type','message']),description:'The errors under this one, the nearest cause first. Spool groups by them too. In a Sentry export they come before it in exception.values.'},platform:{...str,description:'Such as javascript, node or python.'},level:str,release:str,environment:str,user:{...str,description:'An opaque id, never a name or email address.'},page:{type:'string',maxLength:2000,description:'For a browser error, the address of the page it happened on. Spool refuses websites the project does not list.'},userAgent:{type:'string',maxLength:1000,description:'The browser that sent it, as its User-Agent header says. Spool leaves out known crawlers.'}},['at','message']);
const oldDecision=object({at:moment,action:{enum:['resolve','resolve_in_current_release','resolve_in_next_release','archive','archive_until','archive_until_escalating','archive_until_count','archive_until_users','reopen'],description:'resolve means until it is seen again.'},until:{...moment,description:'When archive_until ends.'},count:{...num,description:'How many more events end archive_until_count, or how many people archive_until_users.'}},['at','action']);
const oldCase=object({id:{...str,description:'Its id in the old service. The Sentry short id or Spool issue id of an imported issue adds to that issue.'},title:text,kind:{enum:['error','check','performance','unconnected','other'],description:'Defaults to error. Only errors take events. For a scheduled job use check, with its monitor slug as id. unconnected is an error from an app or job that will not send to this project.'},at:moment,count:{...num,description:'Times the old service recorded it in the period. The count of a Sentry issue is over its whole life: use it only when the issue began and ended in the period.'},alerts:{...num,description:'Times the old service told someone. One alert that went to several people or places counts once. Leave it out when unknown; 0 means nobody was told.'},alertTimes:{type:'array',items:moment,maxItems:100,description:'When the old service told someone, if known. Shows an alert that Spool would send late or not at all.'},url:text,events:{type:'array',items:oldEvent,maxItems:2000},decisions:{type:'array',items:oldDecision,maxItems:100,description:'What people did with it in the old service. Without these the replay cannot show an error that came back.'}},['id']);
const definitions=[
 ['projects.list','GET','projects',object({}),true,['standard'],['TEAM-001']],
 ['projects.connect','POST','connect',object({workspace:{...str,description:'Company name. Must match organization.name in spool.access.read once one exists.'},ownerName:str,projectId:{...str,description:'The id returned by spool.projects.create, or a new short id for the first project.'},name:{...str,description:'Exact current name when the project already exists.'},release:str,build:str,ingestKeySha256:keyDigest,website:{type:'string',maxLength:1024,description:'Exact origin of the browser app, such as https://shop.example. Browser events from other origins are refused.'}},['workspace','projectId','name','ingestKeySha256']),false,['access','security','live'],['TEAM-001','ERR-004','ALERT-001']],
 ['projects.create','POST','projects',object({name:str}),false,['standard'],['TEAM-001']],
 ['projects.origins','GET','project-origins',fields({}),true,['standard'],['ERR-004']],
 ['projects.allow_origin','POST','project-origins',fields({website:{type:'string',minLength:1,maxLength:1024,description:'Address of the browser app, such as https://shop.example. Any path is dropped.'}}),false,['security'],['ERR-004']],
 ['projects.verify_intake','POST','intake-proof',fields({release:str,build:str,ingestKeySha256:keyDigest}),false,['standard'],['ERR-004']],
 ['projects.dry_run','POST','dry-run',fields({from:moment,to:{...moment,description:'End of the period, not included. Same form as from.'},source:{type:'string',minLength:1,maxLength:60,description:'Name of the old service, as the owner knows it.'},cases:{type:'array',items:oldCase,maxItems:500}},['project','from','to']),false,['standard'],['ERR-007','ALERT-001']],
 ['issues.list','GET','issues',fields({state:{enum:['open','all']},limit:{type:'integer',minimum:1,maximum:100}},['project']),true,['standard'],['ERR-007']],
 ['issues.read','GET','issue',fields({issue:str}),true,['standard'],['ERR-007']],
 ['packets.read','GET','packet',fields({issue:issueName,detail:{enum:['summary','full'],description:'Defaults to summary, or to full for a project agent key.'}},['project','issue']),true,['standard'],['ERR-007','AI-001']],
 ['outcomes.read','GET','outcomes',fields({}),true,['standard'],['ERR-008']],
 ['issues.search','GET','issue-search',fields({q:eventSearch,status:issueStatus,release:str,sort:{enum:['priority','latest','occurrences']},cursor},['project']),true,['standard'],['ERR-007']],
 ['issues.export','GET','issue-export',fields({q:eventSearch,sort:str,format:{enum:['json','csv']}},['project']),true,['standard'],['ERR-007']],
 ['occurrences.list','GET','occurrences',fields({issue:issueName,q:eventSearch,release:{...str,description:'Exact capture release.'},from:receiptTime('Inclusive'),to:receiptTime('Exclusive'),cursor,order:{enum:['oldest','newest']}},['project']),true,['standard'],['ERR-007']],
 ['occurrences.export','GET','occurrence-export',fields({since:moment,cursor},['project','since']),true,['standard'],['ERR-007']],
 ['occurrences.read','GET','occurrence',fields({eventId}),true,['standard'],['ERR-007']],
 ['feedback.read','GET','feedback-reports',fields({issue:str,cursor,order:{enum:['oldest','newest']}},['project']),true,['standard'],['ERR-007']],
 ['health.read','GET','release-health',fields({from:num,to:num,environment:str},['project']),true,['standard'],['REL-001']],
 ['affected.read','GET','affected-users',affectedInput,true,['standard'],['SDK-008']],
 ['notifications.read','GET','notifications',fields({}),true,['standard'],['ALERT-001']],
 ['proposals.list','GET','proposals',fields({}),true,['standard'],['AI-005']],
 ['proposals.read','GET','proposal',fields({id:str}),true,['standard'],['AI-005']],
 ['proposals.create','POST','proposals',fields(proposal,['project','kind','source','revision','rationale','variants','window']),false,['standard'],['AI-005']],
 ['issues.update','PATCH','issue',fields({issue:str,state:{enum:['open','acknowledged','resolved','suppressed']},revision:num,version:{type:'string',minLength:1,maxLength:2048,description:'In place of revision: copy priority_version from spool.issues.read. New events do not change it.'},resolution:{...object({mode:{enum:['current','next','named','plain']},release:str},['mode']),description:'Only for resolved. Left out, it is current: only an event from a later release reopens the issue. Use plain when the app sends no release, so that any next event does. Supply release only for named, using a registered project release.'}},['project','issue','state']),false,['standard','live'],['ERR-006','TEAM-003']],
 ['issues.assignees','GET','assignment-members',fields({}),true,['standard'],['TEAM-003']],
 ['issues.assign','PATCH','issue-assignment',fields({issue:str,revision:num,member:{...str,type:['string','null'],description:'Exact id from spool.issues.assignees, or null to clear responsibility. No access change.'}}),false,['standard'],['TEAM-003']],
 ['issues.set_priority','PUT','issue-priority',fields({issue:str,priority:{enum:['high','medium','low']},version:{type:'string',minLength:1,maxLength:2048,description:'Copy priority_version from spool.issues.read.'}}),false,['standard'],['ERR-006','TEAM-003']],
 ['issues.comment','POST','issue-comment',fields({issue:issueName,body:{type:'string',minLength:1,maxLength:4000,description:'Private project note. Write times as ISO dates: long digit runs, including Unix milliseconds, are stored as [number].'}}),false,['standard'],['ERR-006','TEAM-003']],
 ['issues.discussion','GET','issue-discussion',fields({issue:str,cursor},['project','issue']),true,['standard'],['ERR-007','TEAM-003']],
 ['grouping.read','GET','corrections',fields({}),true,['standard'],['ERR-006','AI-005']],
 ['grouping.preview','POST','grouping-preview',fields(proposal,['project','kind','source','revision']),false,['standard'],['ERR-006','AI-005']],
 ['grouping.apply','POST','grouping-apply',fields({id:str}),false,['standard'],['ERR-006','AI-005']],
 ['grouping.undo','POST','grouping-undo',fields({id:str}),false,['standard'],['ERR-006']],
 ['grouping.read_rules','GET','rules',fields({}),true,['standard'],['ERR-006']],
 ['grouping.preview_rules','POST','rules-preview',fields({policy:groupingRules}),true,['standard'],['ERR-006']],
 ['grouping.save_rules','PUT','rules',fields({policy:groupingRules,revision:num,previewToken:{...text,maxLength:16000,description:'The token spool.grouping.preview_rules returned for exactly these rules.'}}),false,['live'],['ERR-006']],
 ['grouping.undo_rules','PUT','rules-undo',fields({revision:{...num,description:'The present revision, from spool.grouping.read_rules.'},restore:{...num,description:'An earlier revision to put back. Defaults to the one before; 0 is no rules at all.'}},['project','revision']),false,['live'],['ERR-006']],
 ['reproducers.read','GET','reproducers',fields({issue:str}),true,['standard'],['AI-002']],
 ['reproducers.create','POST','reproducers',fields({event:str,export:str,input:{type:'array',maxItems:100}},['project','event','input']),false,['standard'],['AI-002']],
 ['reproducers.run','POST','reproducer-run',fields({id:str,release:str},['project','id']),false,['standard'],['AI-002']],
 ['reproducers.claim','POST','reproducer-claim',fields({id:str}),false,['standard'],['AI-002']],
 ['repairs.read','GET','repairs',fields({issue:str,id:str},['project','issue']),true,['standard'],['ERR-008','AI-004']],
 ['repairs.record','POST','repairs',fields({issue:issueName,link:bounded(2048),note:bounded(1000,'; longer text goes in spool.issues.comment')},['project','issue','link']),false,['standard'],['ERR-008']],
 ['repairs.check','POST','repair-check',fields({id:str,revision:num,name:{...str,maxLength:80,description:'Up to 80 characters.'},outcome:{enum:['passed','failed','not_run']},note:bounded(300,'; longer text goes in spool.issues.comment')},['project','id','revision','name','outcome']),false,['standard'],['ERR-008','AI-004']],
 ['repairs.record_fact','POST','repair-fact',fields({id:str,revision:num,fact:{enum:['approved','merged','deployed','exercised']},release:str,note:bounded(1000,'; longer text goes in spool.issues.comment')},['project','id','revision','fact']),false,['standard'],['ERR-008']],
 ['fixes.read','GET','fixes',fields({issue:str,id:str,cursor},['project','issue']),true,['standard'],['AI-003']],
 ['fixes.create','POST','fixes',fields({reproducer:str,run:str,repository:str,base:str,flow:str,durationMinutes:{type:'integer',minimum:1,maximum:10080}},['project','reproducer','run','repository','flow']),false,['standard'],['AI-003']],
 ['fixes.advance','POST','fix-advance',fields({id:str}),false,['external'],['AI-003']],
 ['releases.read','GET','releases',fields({}),true,['standard'],['REL-001']],
 ['releases.record','POST','releases',fields({name:str,build:str,manifest:{type:'object'}},['project','name','build']),false,['standard'],['REL-001']],
 ['deployments.read','GET','deployments',fields({}),true,['standard'],['REL-001']],
 ['deployments.record','POST','deployments',fields({release:str,build:str,manifest:object({commitSha:str,repository:str,environment:str,deployedAt:str})}),false,['standard'],['REL-001']],
 ['alerts.read','GET','alerts',fields({}),true,['standard'],['ALERT-001']],
 ['alerts.destinations','GET','destinations',fields({}),true,['standard'],['ALERT-001']],
 ['alerts.preview','POST','alert-preview',fields({id:{...str,description:'The rule to change. Leave out id and revision for a new rule.'},...rule,conditions:config},['project',...Object.keys(newRule)]),false,['standard'],['ALERT-001']],
 ['alerts.create','POST','alert-create',fields({...newRule,conditions:config,previewToken:str},['project',...Object.keys(newRule)]),false,['standard','live','external'],['ALERT-001','ALERT-002']],
 ['alerts.update','PUT','alert',fields({id:str,...rule,conditions:config,previewToken:str},['project','id',...Object.keys(rule)]),false,['standard','live','external'],['ALERT-001']],
 ['alerts.test','POST','alert-test',fields({id:str}),false,['standard','external'],['ALERT-001','SURFACE-002']],
 ['alerts.review_test','POST','alert-review',fields({id:str,testId:{...str,description:'The id spool.alerts.test returned.'}}),false,['security'],['ALERT-002']],
 ['alerts.connect_oncall','POST','oncall-destination',fields({label:{...str,maxLength:100,description:'Name people see in Spool, such as On call.'},endpoint:{...str,maxLength:400,description:'Event address: https://YOUR-ONCALL/api/ingress/SOURCE, where SOURCE is the source id in Oncall.'},service:{...str,maxLength:100,description:'Service id in Oncall.'},environment:{...str,maxLength:100,description:'Environment the source sends for, such as production.'}}),false,['security'],['ALERT-002']],
 ['followups.read','GET','followup',fields({}),true,['standard'],['ALERT-004']],
 ['followups.update','PUT','followup',fields({destination:{type:['string','null']},channel:{enum:['mail','webhook']},revision:num},['project','destination']),false,['standard','live','external'],['ALERT-004']],
 ['access.read','GET','access',object({id:str},[]),true,['standard'],['TEAM-001']],
 ['access.update','PUT','access-member',object({id:str,version:num,role:{enum:['admin','billing','member','read-only']},grants}),false,['access'],['TEAM-001']],
 ['credentials.list','GET','credentials',fields({}),true,['standard'],['ERR-004']],
 ['credentials.read','GET','credential',object({id:str}),true,['standard'],['ERR-004']],
 ['credentials.create','POST','credential-create',fields({kind:{enum:['ingest','deploy'],description:'ingest sends events from the app. deploy registers releases and uploads source maps from the build.'},keySha256:keyDigest,name:{...str,maxLength:100}},['project','kind','keySha256']),false,['access','security'],['ERR-004']],
 ['credentials.update','DELETE','credential',object({id:str}),false,['access','security'],['ERR-004']],
 ['retention.read','GET','retention',fields({}),true,['standard'],['GOV-002']],
 ['retention.preview','POST','retention-preview',fields({windows:{type:'object'}}),true,['standard'],['GOV-002']],
 ['retention.update','PUT','retention',fields({revision:num,windows:{type:'object'},at:num,token:str},['project','revision','windows','at','token']),false,['standard','destructive'],['GOV-002','SURFACE-003']],
 ['privacy.propose_rule','GET','scrubbing-proposal',fields({
  selector:{...str,description:'The field to scrub: $message, $exception.value, $breadcrumbs.message, $tags.name, $extra.name, $contexts.name.key, $user.email, $request.headers.name or $frame.vars.name.'},
  pattern:{enum:['credit_card','ip_address','email','password','auth_token','us_ssn','regex']},
  regex:{type:'string',minLength:1,maxLength:256,description:'Only with pattern regex. No groups, lookarounds or backreferences. Describe the shape of the private value; never quote the value itself.'},
  method:{enum:['remove','mask','hash','replace']},replacement:{type:'string',maxLength:256,description:'Only with method replace.'},
 },['project','selector','pattern','method']),true,['standard'],['SDK-003']],
 ['privacy.preview','GET','privacy',fields({}),true,['standard'],['BASE-DATA-003']],
 ['privacy.erase','POST','privacy',fields({planHash:str}),false,['destructive'],['BASE-DATA-003']],
 ['privacy.continue','POST','erasure-resume',object({id:str}),false,['destructive'],['BASE-DATA-003']],
 ['witness.read','GET','witness',fields({}),true,['standard'],['ERR-010','AUDIT-001']],
];
// Issuing a key belongs with connecting a project. Existing spool:credentials
// consents were given for revocation and must not gain it.
const writeScope=verb=>({'proposals.create':'spool:propose','credentials.create':'spool:projects'})[verb]??`spool:${verb.split('.')[0]}`;
export const catalogue=definitions.map(([verb,method,route,inputSchema,readOnly,classes,clauses])=>({...verb==='fixes.advance'?{proof:'native',proofKind:'repository_grant'}:{},name:`spool.${verb}`,scope:readOnly?'spool:evidence':writeScope(verb),method,route,inputSchema,readOnly,classes,clauses}));
export const localScopes=['spool:evidence','spool:propose'];
// A key the owner makes for an agent of their own. Connecting projects, people's
// access, keys, stored-data limits and erasure stay out: without a Business to
// answer for the agent, only the owner decides those, in the app.
export const ownKeyScopes={look:['spool:evidence'],work:['spool:propose','spool:issues','spool:grouping','spool:reproducers',
 'spool:repairs','spool:fixes','spool:releases','spool:deployments','spool:alerts','spool:followups']};
export const notTools=[
 {clauses:['ERR-001','SDK-001'],reason:'connector'},
 {clauses:['MIG-001','ERR-009'],reason:'import-door'},
 {clauses:['OPS-001'],reason:'installation'},
 {clauses:['AI-002'],reason:'connector'},
 {clauses:['AI-003'],reason:'screen'},
];

const resourceRoot='spool://projects/{project}';
export const resourceTemplates=['spool://projects/{project}',`${resourceRoot}/issues/{id}`,`${resourceRoot}/issues/{id}/packet`,`${resourceRoot}/outcomes`,...['grouping-proposals','reproducers','repairs','fixes','releases','deployments','alerts'].map(area=>`${resourceRoot}/${area}/{id}`),`${resourceRoot}/retention-policy`,`${resourceRoot}/follow-up`,'spool://people/{id}','spool://credentials/{id}'];
