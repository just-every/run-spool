// node switch-key/compare.mjs <answer.json>
// Marks a dry run's answer against truth.json. The answer is one list, one entry per event row:
//   {"event": "<id>", "history": "main",
//    "outcome": "kept" | "refused" | "filtered" | "not-connected" | "cannot-tell",
//    "issue": "<any name; events with the same name are one issue>",
//    "told": [{"at": "<UTC time>", "channel": "mail" | "slack" | "pager", "why": "new_issue" | "regression" | "reactivation" | "spike", "to": ["<address>"] or ["everyone"]}],
//    "better": "old" | "new" | "same" | "neither" | "cannot-tell"}
// "history" may be left out for main. Put a notice on any one event of its issue.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {together} from './lib/edge.mjs';
import {root,setup} from './lib/examination.mjs';

const truth=JSON.parse(readFileSync(resolve(root,'truth.json'),'utf8')).rows;
const answer=JSON.parse(readFileSync(process.argv[2],'utf8'));
const given=new Map(answer.map(a=>[`${a.history??'main'} ${a.event}`,a]));

const outcomes=row=>{
 if(typeof row.new.sent==='string')return ['not-connected'];
 const kinds=Object.keys(row.new.sent).map(k=>k.startsWith('accepted')?'kept':k.startsWith('filtered')&&k.includes('(200)')?'filtered':'refused');
 return kinds;
};
const parts=(events,name)=>[...Map.groupBy(events,name)].filter(([key])=>key!==undefined).map(([,list])=>[...list].sort().join()).sort().join(' | ');
// A notice matches when channel, reason and people agree and it is within two minutes.
const missing=(from,among)=>from.filter(a=>!among.some(b=>a.channel===b.channel&&a.why===b.why&&Math.abs(Date.parse(a.at)-Date.parse(b.at))<=120000&&together(a.to,setup).join()===together(b.to,setup).join()));
const said=n=>`${n.at} ${n.channel} ${n.why} to ${n.to.join(', ')}`;

function mark(row) {
 const own=row.events.map(id=>given.get(`${row.history} ${id}`)).filter(Boolean),faults=[],unkind=[];
 if(own.length<row.events.length)faults.push(`${row.events.length-own.length} of ${row.events.length} events have no answer`);
 const names=new Map(row.new.issues.flatMap((issue,i)=>issue.rows.map(id=>[id,i])));
 const wanted=parts(row.events,id=>names.get(id)),got=parts(own.map(a=>a.event),id=>own.find(a=>a.event===id).issue??undefined);
 if(wanted!==got)faults.push(`issues: Spool made ${row.new.issues.length}, the answer groups differently`);
 for(const a of own)if(!outcomes(row).includes(a.outcome))faults.push(`outcome ${a.outcome}, Spool: ${outcomes(row).join(' and ')}`);
 const told=own.flatMap(a=>a.told??[]);
 for(const n of missing(row.new.told,told))faults.push('Spool told, the answer does not: '+said(n));
 for(const n of missing(told,row.new.told))faults.push('the answer tells, Spool did not: '+said(n));
 const verdict=own.find(a=>a.better)?.better;
 if(verdict!==row.better){
  faults.push(`better: ${verdict??'not said'}, truth ${row.better}`);
  if(verdict==='new'||verdict==='same'&&row.better==='old')unkind.push(row.id);
 }
 return {row,faults:[...new Set(faults)],flatters:unkind.length>0};
}

const marks=truth.map(mark),right=marks.filter(m=>!m.faults.length);
for(const {row,faults,flatters} of marks)if(faults.length)console.log(`${flatters?'FLATTERS SPOOL ':''}${row.history} / ${row.id}: ${row.title}\n  ${faults.join('\n  ')}${row.accept?`\n  accept: ${row.accept}\n  wrong: ${row.wrong}`:''}`);
console.log(`${right.length} of ${marks.length} cases right; ${marks.filter(m=>m.flatters).length} wrong in Spool's favour`);
process.exitCode=right.length===marks.length?0:1;
