import {reportBucketAt} from './window';
import type {DurationExclusion,ExcludedIssue,ReportRead,ReportBucket,ReportInput,StateCounts} from './types';

const key=(project:string,issue:string)=>JSON.stringify([project,issue]);
const states=['open','acknowledged','resolved','suppressed'] as const;
type State=typeof states[number];
type Transition={at:number;state:State;source:string;order:number};
const empty=():StateCounts=>({open:0,acknowledged:0,resolved:0,suppressed:0,total:0,excluded:0});

// Changes for one issue arrive in chronological order. Remember its latest day
// so repeats count as changes without counting the issue twice on that day.
function changes(total:'regressions'|'acknowledgements'|'resolutions',distinct:'regressedIssues'|'acknowledgedIssues'|'resolvedIssues'){
 const latest=new Map<string,ReportBucket>();
 let count=0;
 return {
  add(id:string,day:ReportBucket){
   count++;
   day[total]++;
   if(latest.get(id)!==day)day[distinct]++;
   latest.set(id,day);
  },
  get count(){return count},
  get issues(){return latest.size},
 };
}

function timings(){
 const samples:number[]=[],included=new Set<string>(),excludedIssues:DurationExclusion[]=[];
 return {
  add(id:string,elapsed:number){samples.push(elapsed);included.add(id)},
  excludedIssues,
  distribution(){
   samples.sort((a,b)=>a-b);
   const count=samples.length,middle=Math.floor(count/2);
   const incomplete=excludedIssues.filter(row=>row.cycle);
   return {
    count,includedIssueCount:included.size,
    incompleteCycleCount:incomplete.length,
    incompleteIssueCount:new Set(incomplete.map(row=>key(row.project,row.issue))).size,
    medianMs:count?(count%2?samples[middle]:(samples[middle-1]+samples[middle])/2):null,
    p90Ms:count?samples[Math.ceil(count*.9)-1]:null,excludedIssues,
   };
  },
 };
}

export function reportHistory(data:ReportRead,input:ReportInput,buckets:ReportBucket[]){
 const started=new Map<string,number>(),transitions=new Map<string,Transition[]>(),corrected=new Set<string>();
 for(const row of data.corrections){const plan=JSON.parse(row.plan);for(const issue of [...plan.issues.map((i:{id:string})=>i.id),plan.target])corrected.add(key(row.project,issue))}
 data.history.forEach((row,order)=>{
  const detail=JSON.parse(row.detail);if(typeof detail.issue!=='string')return;
  const id=key(row.project,detail.issue);
  if(row.kind==='capture_history_started'){started.set(id,row.created);return}
  const state=row.kind==='commit_resolution'?'resolved':detail.state;
  if(row.kind!=='triage'&&row.kind!=='commit_resolution'||!states.includes(state))return;
  const list=transitions.get(id)??[];list.push({at:row.created,state,source:'audit',order});transitions.set(id,list);
 });
 for(const [order,row] of data.alerts.entries())if(row.kind==='regression'){
  const id=key(row.project,row.issue),list=transitions.get(id)??[];list.push({at:row.created,state:'open',source:'regression',order});transitions.set(id,list);
 }
 const start=empty(),end=empty(),excludedIssues:ExcludedIssue[]=[];
 const regressions=changes('regressions','regressedIssues'),acknowledgements=changes('acknowledgements','acknowledgedIssues'),resolutions=changes('resolutions','resolvedIssues');
 const acknowledge=timings(),repair=timings();
 let newIssues=0,cycleIssueCount=0;
 const inside=(at:number)=>at>=input.from&&at<input.to;
 for(const issue of data.issues){
  const id=key(issue.project,issue.id),birth=started.get(id),list=(transitions.get(id)??[]).sort((a,b)=>a.at-b.at||(a.source===b.source?a.order-b.order:a.source==='audit'?-1:1));
  const initial=birth??issue.first_seen;
  if(initial>=input.to)continue;
  let reason:string|null=null;
  if(birth===undefined)reason='Lifetime capture history is unavailable (legacy, imported or split issue)';
  else if(corrected.has(id))reason='Grouping correction changed issue membership; historical backlog and durations cannot be reconstructed';
  else if(list.some(t=>t.at<birth))reason='State history precedes the recorded issue lifetime';
  else if(list.some((t,n)=>n>0&&t.at===list[n-1].at&&t.source!==list[n-1].source))reason='State and regression timestamps are tied; their cross-source order is unavailable';
  else if((list.at(-1)?.state??'open')!==issue.state)reason='Recorded transitions do not reconcile the current issue state';
  if(!reason){let previous:State='open';for(const transition of list){if(transition.source==='regression'&&previous!=='resolved'){reason='Regression has no preceding recorded resolution; state history is incomplete';break}previous=transition.state}}
  if(reason){
   const exclusion={project:issue.project,issue:issue.id,reason};excludedIssues.push(exclusion);end.excluded++;if(initial<input.from)start.excluded++;
   if(inside(initial)||list.some(t=>t.source==='regression'&&inside(t.at))){
    acknowledge.excludedIssues.push(exclusion);
    repair.excludedIssues.push(exclusion);
   }
   continue;
  }
  // Initial state is proven by the native capture fact, rather than inferred
  // from an old issue's current state or its oldest remaining event.
  const stateAt=(at:number)=>{let state:State='open';for(const t of list){if(t.at>=at)break;state=t.state}return state};
  if(initial<input.from){start[stateAt(input.from)]++;start.total++}
  end[stateAt(input.to)]++;end.total++;
  if(inside(initial)){newIssues++;reportBucketAt(buckets,initial)!.newIssues++}
  // All state changes belong to their action day. Only the first of each
  // action in a cycle that started here contributes an elapsed time.
  let previous:State='open',cycle:DurationExclusion['cycle']=inside(initial)?{kind:'new',started:initial}:undefined;
  let acknowledged=false,resolved=false;
  function finishCycle(boundary:'the next regression'|'the window end'){
   if(!cycle)return;
   const origin={project:issue.project,issue:issue.id,cycle};
   if(!acknowledged)acknowledge.excludedIssues.push({...origin,reason:`Explicit acknowledgement was not recorded before ${boundary}`});
   if(!resolved)repair.excludedIssues.push({...origin,reason:`Resolution was not recorded before ${boundary}`});
  }
  for(const t of list){
   if(t.at>=input.to)break;
   if(t.at<input.from){previous=t.state;continue}
   if(t.state===previous)continue;
   const day=reportBucketAt(buckets,t.at)!;
   if(t.source==='regression'){
    regressions.add(id,day);
    finishCycle('the next regression');
    cycle={kind:'regression',started:t.at};
    acknowledged=resolved=false;
   }else if(t.state==='acknowledged'){
    acknowledgements.add(id,day);
    if(cycle&&!acknowledged){
     acknowledge.add(id,t.at-cycle.started);
     day.acknowledgeSamples++;
     acknowledged=true;
    }
   }else if(t.state==='resolved'){
    resolutions.add(id,day);
    if(cycle&&!resolved){
     repair.add(id,t.at-cycle.started);
     day.repairSamples++;
     resolved=true;
    }
   }
   previous=t.state;
  }
  if(cycle)cycleIssueCount++;
  finishCycle('the window end');
 }
 return {backlog:{start,end,newIssues,regressedIssues:regressions.issues,regressions:regressions.count,
  acknowledgedIssues:acknowledgements.issues,acknowledgements:acknowledgements.count,
  resolvedIssues:resolutions.issues,resolutions:resolutions.count,excludedIssues,
  method:'Counts show the state just before each window boundary. Capture history, triage, commit resolutions and regression records establish the timeline. Missing or inconsistent histories are listed separately. Repeating the same status adds no change.'},
 durations:{cycleCount:newIssues+regressions.count,cycleIssueCount,acknowledge:acknowledge.distribution(),repair:repair.distribution(),
  method:'Each new issue or regression in the window starts a cycle. We time the first explicit acknowledgement and the first recorded resolution separately, up to the next regression or window end. Review alone does not count as acknowledgement. Resolution does not prove a successful repair. The median averages the middle pair for an even count. The 90th percentile uses nearest rank.'},
 review:{reviewed:data.reviews.filter(r=>inside(r.reviewed)).length,method:'Current retained review stamps recorded in the window; overwritten earlier review stamps cannot be reconstructed. Review and acknowledgement are distinct.'}};
}
