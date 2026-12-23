// Reads what Spool recorded and what crossed the network edge, case by case.
// Ids Spool makes up are left out, so that two runs of one commit agree.
import {together} from './edge.mjs';
import {occurrences} from './history.mjs';

const iso=time=>new Date(time).toISOString();
const reason=answer=>{
 const body=JSON.parse(answer.answer);
 return body.outcome?`${body.outcome}: ${[body.reason,...body.filters??[]].filter(Boolean).join(', ')} (${answer.status})`:answer.status===200?'accepted':`refused (${answer.status})`;
};
const tally=list=>list.reduce((all,key)=>({...all,[key]:(all[key]??0)+1}),{});

/** The kind of alert a message is about, from its own words at the edge. */
function told(message,alerts) {
 const alert=alerts.find(a=>message.text.includes(a.issue)&&a.created<=Date.parse(message.at)&&(message.subject+message.text).toLowerCase().includes(a.kind.replaceAll('_',' ')))
  ??alerts.findLast(a=>message.text.includes(a.issue)&&a.created<=Date.parse(message.at));
 return alert&&{alert,line:{at:message.at,channel:message.service,to:[...message.to].sort(),why:alert.kind,answered:message.status}};
}

/** Several mails of one alert are one line that names everyone it reached. */
function gather(lines,setup) {
 const joined=new Map();
 for(const line of lines){
  const key=[line.at,line.channel,line.why,line.answered].join(),same=joined.get(key);
  if(same)same.to=[...new Set([...same.to,...line.to])].sort();else joined.set(key,{...line});
 }
 return [...joined.values()].map(line=>({...line,to:together(line.to,setup)}));
}

export async function measure({rows},setup,{spool,answers,notSent,settingMessages}) {
 const {rows:sql}=spool;
 const kept=new Map((await sql('SELECT id,issue FROM events')).map(e=>[e.id,e.issue]));
 const issues=new Map((await sql('SELECT id,project,title,state,count FROM issues')).map(i=>[i.id,i]));
 const alerts=await sql('SELECT id,issue,kind,created FROM alerts ORDER BY created,id');
 const intents=await sql('SELECT i.alert_id,i.channel,i.state,i.code,s.reason held FROM alert_intents i LEFT JOIN alert_suppressed s ON s.delivery_id=i.id AND s.released_at IS NULL');
 const decisions=await sql("SELECT issue,start,end,fired,json_extract(reason,'$.metric') metric,json_extract(reason,'$.count') count,json_extract(reason,'$.users') users FROM alert_decisions ORDER BY start,issue");
 const attention=await sql("SELECT z.issue,f.reason,f.created FROM follow_up_attention f JOIN issue_suppressions z ON f.source_id='suppression:'||z.id");
 const messages=spool.sent.slice(settingMessages).filter(m=>!(m.service==='mail'&&m.text.includes('/auth/confirm')));

 return function measured(caseId) {
  const own=rows.filter(r=>r.caseId===caseId),every=own.flatMap(occurrences);
  if(every.every(e=>notSent.includes(e.id)))return {sent:'nothing: there is no live door for it',issues:[],alerts:[],told:[],held:[],needsAttention:[],windows:[]};
  const found=[...new Set(every.map(e=>kept.get(e.id)).filter(Boolean))],mine=alerts.filter(a=>found.includes(a.issue));
  return {
   sent:tally(every.map(e=>{const said=reason(answers.get(e.id));return said==='accepted'&&!kept.has(e.id)?'filtered: answered as accepted, not kept (200)':said})),
   issues:found.map(id=>({title:issues.get(id).title,state:issues.get(id).state,counted:issues.get(id).count,rows:own.filter(r=>kept.get(r.id)===id).map(r=>r.id)})),
   alerts:mine.map(a=>({at:iso(a.created),kind:a.kind})),
   told:gather(messages.map(m=>told(m,mine)?.line).filter(Boolean),setup),
   held:intents.filter(i=>i.held&&mine.some(a=>a.id===i.alert_id)).map(i=>({at:iso(mine.find(a=>a.id===i.alert_id).created),channel:i.channel,because:i.held})),
   needsAttention:attention.filter(a=>found.includes(a.issue)).map(a=>({at:iso(a.created),because:a.reason})),
   windows:decisions.filter(d=>found.includes(d.issue)&&(d.fired||d.count>=10)).map(d=>({from:iso(d.start),to:iso(d.end),metric:d.metric,count:d.count,...d.metric==='users'?{people:d.users}:{},fired:!!d.fired})),
  };
 };
}

/** What the project as a whole recorded as not kept. */
export const refusals=async spool=>(await spool.rows('SELECT project,reason,SUM(count) count FROM outcomes GROUP BY project,reason ORDER BY project,reason'));
