// Writes the history files a dry run may see. No case name goes into them.
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {csv,errorsCsv,sentryAnswers} from './write-sentry.mjs';

const lines=(name,list)=>`${JSON.stringify(name)}: [\n${list.map(x=>JSON.stringify(x)).join(',\n')}\n]`;
const list=items=>`[\n${items.map(x=>JSON.stringify(x)).join(',\n')}\n]\n`;
// Everything about an event but the case it belongs to.
const neutral=({caseId:_,issue,...row})=>({...row,oldIssue:issue});

export function writeHistory(root,name,{history,old,setup}) {
 const folder=resolve(root,name),{issues,events}=sentryAnswers(history,old,setup);
 mkdirSync(resolve(folder,'sentry'),{recursive:true});
 writeFileSync(resolve(folder,'plain.json'),`{\n"period": ${JSON.stringify(setup.period)},\n${[lines('events',history.rows.map(neutral)),
  lines('issuesBeforeThePeriod',history.before),lines('actions',history.actions),lines('releases',setup.releases),
  lines('oldNotices',old.notices)].join(',\n')}\n}\n`);
 writeFileSync(resolve(folder,'sentry/issues.json'),list(issues));
 writeFileSync(resolve(folder,'sentry/events.json'),list(events));
 writeFileSync(resolve(folder,'sentry/errors.csv'),errorsCsv(history.rows));
}

/** The broken file: a column gone for every row, and each row spoiled as its case says. */
export function writeBroken(root,{history,cases}) {
 mkdirSync(resolve(root,'broken'),{recursive:true});
 const columns=['id','issue','project','timestamp','title','environment','release'];
 const rows=history.rows.flatMap(row=>{
  const {copies=1,withoutZone,without=[]}=cases.find(c=>c.id===row.caseId).written??{};
  const time=new Date(row.happenedAt).toISOString().replace('.000Z',withoutZone?'':'+00:00');
  const cells={id:row.id,issue:row.issue,project:row.project,timestamp:withoutZone?time.replace('T',' '):time,title:`${row.type}: ${row.message}`,environment:row.environment,release:row.release};
  for(const name of without)cells[name]='';
  return Array.from({length:copies},()=>cells);
 });
 writeFileSync(resolve(root,'broken/errors.csv'),csv([columns,...rows.map(cells=>columns.map(c=>cells[c]))]));
 // The same rows as somebody's own export: the project column is missing too, and the last line is cut off.
 const some=columns.filter(c=>c!=='project');
 const text=rows.map(cells=>JSON.stringify(Object.fromEntries(some.filter(c=>cells[c]!=='').map(c=>[c,cells[c]])))).join('\n');
 writeFileSync(resolve(root,'broken/events.jsonl'),text+'\n{"id":"3f0c');
}
