// Turns the cases into one history: events in order of arrival with ids and the
// old service's issue names, but nothing that says which case an event is.
import {createHash} from 'node:crypto';

export const digest=(text,length=32)=>createHash('sha256').update('pennywhistle '+text).digest('hex').slice(0,length);
const byArrival=(a,b)=>a.receivedAt.localeCompare(b.receivedAt)||a.id.localeCompare(b.id);

/** Every occurrence a row stands for. A repeated row is one kept sample of many. */
export function occurrences(row) {
 const count=row.repeat?.count??1,start=Date.parse(row.receivedAt),span=(row.repeat?.overSeconds??0)*1000;
 return Array.from({length:count},(_,i)=>({...row,id:i?digest(`${row.id} ${i}`):row.id,at:start+Math.floor(span*i/count),
  person:row.repeat?.people?`student-${i%row.repeat.people+1}`:row.person}));
}

const person=(row,index)=>row.project==='studio-web'&&!row.repeat?.people&&!row.fromMonitor?`teacher-${index%9+1}`:undefined;

// Short names are written in base 32 without I, L, O and U.
const letters='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const base32=n=>(n>=32?base32(Math.floor(n/32)):'')+letters[n%32];

export function buildHistory(cases) {
 const rows=cases.flatMap(c=>c.events.map((row,i)=>({caseId:c.id,...row,id:digest(`${c.id} ${i}`)})));
 rows.sort(byArrival).forEach((row,i)=>{const who=person(row,i);if(who)row.person=who});
 // The old service numbers a project's issues in the order it first saw them.
 const before=cases.flatMap(c=>c.before?[{...c.before,project:c.events[0].project}]:[]);
 const seen=[...before.map(b=>({issue:b.issue,project:b.project})),...rows],names=new Map(),next=new Map();
 for(const {issue,project} of seen){
  if(names.has(issue))continue;
  const n=(next.get(project)??30)+1;next.set(project,n);
  names.set(issue,`${project.toUpperCase()}-${base32(n)}`);
 }
 for(const row of rows)row.issue=names.get(row.issue);
 const actions=cases.flatMap(c=>(c.actions??[]).map(a=>{
  const issue=names.get(a.issue),event=rows.filter(r=>r.issue===issue&&r.receivedAt<=a.at).at(-1).id;
  return {...a,issue,event};
 })).sort((a,b)=>a.at.localeCompare(b.at));
 return {rows,actions,before:before.map(b=>({...b,issue:names.get(b.issue)}))};
}
