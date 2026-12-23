// What the old service did with the same events, by its documented rules: which
// notices it sent, and how each issue stood at the end. The company is invented,
// so this is part of the history as told, not a measurement of the old service.
//   new: first event of an issue in an environment, if that event passes the filter
//   returned: any event of a resolved issue; "in the next release", only in a later release
//   archived: silent; "until it escalates", speaks again on a jump
//   many / many people: over the five minutes or the hour before each event
import {onCall,together} from './edge.mjs';
import {occurrences} from './history.mjs';

const levels=['debug','info','warning','error','fatal'];
const repeatAfter=30*60000;

export function oldService({rows,actions,before},setup) {
 const everyone=[setup.owner,...setup.people].map(p=>p.email),ilse=setup.people.find(p=>p.id==='ilse').email;
 const issues=new Map(),notices=[];
 for(const b of before)issues.set(b.issue,{state:'archived',how:'forever',environments:new Set(['production']),count:b.count,firstSeen:b.firstSeen,recent:[],activity:[{at:b.archivedAt,type:'set_ignored',by:b.archivedBy}],rung:{}});
 const steps=[...rows.flatMap(row=>occurrences(row).map(o=>({at:o.at,event:o,row}))),...actions.map(a=>({at:Date.parse(a.at),action:a}))].sort((a,b)=>a.at-b.at);
 const down=at=>setup.outages.some(o=>o.service==='slack'&&at>=Date.parse(o.from)&&at<Date.parse(o.to));

 for(const {at,event,row,action} of steps){
  if(action){
   const issue=issues.get(action.issue);
   Object.assign(issue,action.action==='resolve'?{state:'resolved',how:action.how,resolvedRelease:issue.release}:{state:'archived',how:action.how});
   issue.activity.push({at:action.at,type:action.action==='resolve'?'set_resolved':'set_ignored',by:action.person,how:action.how});
   continue;
  }
  const notify=(why,channel,to)=>notices.push({at:new Date(at).toISOString(),issue:row.issue,event:event.id,why,channel,to:together(to,setup)});
  const issue=issues.get(row.issue)??{state:'open',environments:new Set(),count:0,firstSeen:event.happenedAt,recent:[],activity:[],rung:{}};
  issues.set(row.issue,issue);
  const first=!issue.environments.has(event.environment),passes=event.environment==='production'&&levels.indexOf(event.level)>=3;
  issue.environments.add(event.environment);issue.count++;issue.lastSeen=event.happenedAt;issue.release=event.release??issue.release;
  issue.recent=[...issue.recent.filter(r=>r.at>at-3600000),{at,person:event.person}];
  if(issue.state==='archived'){
   // One event an hour was the forecast; ten times that is an escalation.
   if(issue.how!=='until_escalating'||issue.recent.length<=10)continue;
   issue.state='open';issue.sub='escalating';issue.activity.push({at:new Date(at).toISOString(),type:'set_escalating'});
   if(passes)notify('escalating','mail',everyone);
  }
  else if(issue.state==='resolved'&&(issue.how!=='next_release'||event.release!==issue.resolvedRelease)){
   issue.state='open';issue.sub='regressed';issue.activity.push({at:new Date(at).toISOString(),type:'set_regression'});
   if(passes)notify('returned','mail',everyone);
  }
  else if(first&&passes){
   notify('new','mail',everyone);
   if(row.project===setup.slack.project)notify('new','slack',[down(at)?'unknown: Slack was out of service':setup.slack.channelId]);
  }
  const ring=(name,due,channel,to)=>{if(due&&!(at-issue.rung[name]<repeatAfter)){issue.rung[name]=at;notify(name,channel,to)}};
  if(row.project===setup.pager.project)ring('many',issue.recent.filter(r=>r.at>at-300000).length>=50,'pager',[onCall(setup.rota,at)]);
  if(row.project===setup.slack.project)ring('many people',new Set(issue.recent.map(r=>r.person).filter(Boolean)).size>10,'mail',[ilse]);
 }
 return {issues,notices};
}
