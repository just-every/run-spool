// Lives one history through the built Spool and prints its answer rows as JSON.
//   node switch-key/lib/measure-one.mjs <history> <file for the result> [burst size, for a quick look only]
import {writeFileSync} from 'node:fs';
import {answerRow,paper,setup} from './examination.mjs';
import {measure,refusals} from './measure.mjs';
import {replay} from './replay.mjs';

const [name,output,burst]=process.argv.slice(2),sheet=paper(name),{history,cases}=sheet;
const rows=history.rows.flatMap(row=>{
 const sent=burst&&row.repeat?.count>1000?{...row,repeat:{...row.repeat,count:Number(burst)}}:row;
 return cases.find(c=>c.id===row.caseId).sendTwice?[sent,{...sent}]:[sent];
});
const run=await replay({...history,rows},setup);
try{
 if(run.spool.refused.length)throw new Error('Spool called somewhere unexpected: '+run.spool.refused.join());
 const measured=await measure(burst?{rows}:history,setup,run);
 writeFileSync(output,JSON.stringify({
  rows:cases.map(item=>answerRow(name,sheet,item,measured(item.id))),
  notKept:await refusals(run.spool),
  rulesRefused:run.rulesRefused,
  logged:[...new Set(run.spool.logs)].sort(),
 }));
}finally{await run.spool.close()}
