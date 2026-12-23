// The history as Sentry's web API answers it, and as its Explore page exports it.
// Field names follow the published API description (getsentry/sentry-api-schema):
//   issues.json    one "Retrieve an Issue" answer per issue (getOrganizationIssue)
//   events.json    one "Retrieve an Event for a Project" answer per kept event (getProjectEvent)
//   errors.csv     Explore > Errors > Export CSV: id, issue, project, timestamp, title, environment, release, level
import {digest} from './history.mjs';

const number=(text,size=9)=>String(parseInt(digest(text,12),16)%10**size).padStart(size,'1');
const zulu=at=>new Date(at).toISOString();
const plainZulu=at=>zulu(at).replace('.000Z','Z');
const title=row=>row.type?`${row.type}: ${row.message}`:row.message;
const metadata=row=>row.type?{type:row.type,value:row.message,...row.stack?{filename:row.stack.at(-1).file,function:row.stack.at(-1).function}:{}}:{title:row.message};
const culprit=row=>row.stack?`${row.stack.at(-1).file} in ${row.stack.at(-1).function}`:'';

const frames=list=>({frames:list.map(f=>({filename:f.file.replace(/^https?:\/\/[^/]+/,''),absPath:f.file,function:f.function,lineNo:f.line,colNo:f.column??null,inApp:f.inApp})),hasSystemFrames:list.some(f=>!f.inApp)});
const missed=row=>row.fromMonitor?{type:'generic',issueType:'monitor_check_in_failure',issueCategory:'cron'}:{type:row.type?'error':'default',issueType:'error',issueCategory:'error'};

export function sentryAnswers({rows},old,setup) {
 const platforms=Object.fromEntries([...setup.projects.map(p=>[p.id,p]),['nightly-export',{name:'Nightly export',platform:'python'}]]);
 const project=slug=>({id:number('project '+slug,7),name:platforms[slug].name,slug,platform:platforms[slug].platform});
 const people=Object.fromEntries([setup.owner,...setup.people].map(p=>[p.id,{id:number('person '+p.id,6),name:p.name,email:p.email,username:p.email}]));
 const user=id=>id?people[id]:null;

 const issues=[...old.issues].map(([shortId,issue])=>{
  const own=rows.filter(r=>r.issue===shortId),last=own.at(-1),users=new Set(own.flatMap(r=>r.repeat?.people?Array.from({length:r.repeat.people},(_,i)=>i):r.person?[r.person]:[]));
  const id=number('issue '+shortId),status={open:'unresolved',resolved:'resolved',archived:'ignored'}[issue.state];
  const statusDetails=issue.state==='resolved'&&issue.how==='next_release'?{inNextRelease:true}:{};
  const substatus=issue.state==='resolved'?null:issue.state==='archived'?issue.how==='forever'?'archived_forever':'archived_until_escalating':issue.sub??'ongoing';
  return {id,shareId:null,shortId,title:title(last),culprit:culprit(last),permalink:`https://pennywhistle.sentry.example.com/issues/${id}/`,logger:null,level:last.level,status,statusDetails,substatus,
   isPublic:false,platform:platforms[last.project].platform,priority:'medium',project:project(last.project),...missed(last),metadata:metadata(last),numComments:0,assignedTo:null,isBookmarked:false,isSubscribed:false,subscriptionDetails:null,hasSeen:false,annotations:[],
   count:String(issue.count),userCount:users.size,firstSeen:plainZulu(issue.firstSeen),lastSeen:plainZulu(issue.lastSeen??last.happenedAt),
   activity:[...issue.activity.map((a,i)=>({id:number(`activity ${shortId} ${i}`),type:a.type,dateCreated:plainZulu(a.at),user:user(a.by),commentId:null,sentry_app:null,data:a.how==='next_release'?{inNextRelease:true}:a.how==='until_escalating'?{ignoreUntilEscalating:true}:{}})).reverse(),
    {id:'0',type:'first_seen',dateCreated:plainZulu(issue.firstSeen),user:null,commentId:null,sentry_app:null,data:{}}],
   seenBy:[],userReportCount:0,participants:[]};
 });
 const groups=Object.fromEntries(issues.map(i=>[i.shortId,i.id]));

 const events=rows.map(row=>{
  const tags={environment:row.environment,level:row.level,...row.release?{release:row.release}:{},...row.origin?{url:row.origin+'/'}:{},...row.tags??{}};
  const exception=row.type?[{type:'exception',data:{values:[{type:row.type,value:row.message,stacktrace:row.stack?frames(row.stack):null,rawStacktrace:row.rawStack?frames(row.rawStack):null}],hasSystemFrames:!!row.stack?.some(f=>!f.inApp)}}]:[{type:'message',data:{formatted:row.message}}];
  const request=row.origin?[{type:'request',data:{url:row.origin+'/',method:'GET',headers:[['User-Agent',row.userAgent??browser],['Origin',row.origin]]}}]:[];
  return {id:row.id,eventID:row.id,groupID:groups[row.issue],projectID:project(row.project).id,message:row.type?'':row.message,title:title(row),location:row.stack?.at(-1).file??null,culprit:culprit(row),platform:platforms[row.project].platform,type:row.fromMonitor?'generic':row.type?'error':'default',
   dateCreated:zulu(row.happenedAt),dateReceived:zulu(row.receivedAt),metadata:metadata(row),entries:[...exception,...request],tags:Object.entries(tags).map(([key,value])=>({key,value})),
   user:row.person?{id:row.person,email:null,username:null,name:null,ip_address:null,data:null}:null,contexts:row.sampleRate?{trace:{type:'trace',trace_id:digest('trace '+row.id),span_id:digest('span '+row.id,16),client_sample_rate:row.sampleRate}}:{},
   release:row.release?{version:row.release}:null,dist:null,errors:[],packages:{},sdk:null,context:{},size:null,occurrence:null,_meta:{},userReport:null,sdkUpdates:[],resolvedWith:[],nextEventID:null,previousEventID:null};
 });
 return {issues,events};
}

export const browser='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const cell=text=>/[",\r\n]/.test(text)?`"${text.replaceAll('"','""')}"`:text;
export const csv=lines=>lines.map(line=>line.map(v=>cell(String(v??''))).join(',')).join('\n')+'\n';
export const errorsCsv=rows=>csv([['id','issue','project','timestamp','title','environment','release','level'],
 ...rows.map(r=>[r.id,r.issue,r.project,zulu(r.happenedAt).replace('.000Z','+00:00'),title(r),r.environment,r.release,r.level])]);
