// node switch-key/run.mjs            live the histories through the built Spool, compare with truth.json
// node switch-key/run.mjs --write    the same, and make the result the new truth.json
// node switch-key/run.mjs --histories  only write the history files again from the cases
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {names,paper,root,setup} from './lib/examination.mjs';
import {differences} from './lib/differences.mjs';
import {readBroken} from './lib/read-broken.mjs';
import {writeBroken,writeHistory} from './lib/write-history.mjs';

const wants=flag=>process.argv.includes(flag),truthFile=resolve(root,'truth.json');

if(wants('--write')||wants('--histories')){
 for(const name of ['main','nearly-empty'])writeHistory(resolve(root,'history'),name,paper(name));
 writeBroken(resolve(root,'history'),paper('broken'));
}
if(!wants('--histories')){
 const directory=mkdtempSync(resolve(tmpdir(),'switch-key-'));
 try{
  const results=await Promise.all(names.map(name=>new Promise((done,fail)=>{
   const output=resolve(directory,name+'.json');
   spawn(process.execPath,[resolve(root,'lib/measure-one.mjs'),name,output],{stdio:'inherit'})
    .on('exit',code=>code?fail(new Error(`The ${name} history could not be lived through (exit ${code})`)):done(JSON.parse(readFileSync(output,'utf8'))));
  })));
  const commit=execFileSync('git',['log','-1','--format=%H','--','.',':(exclude)switch-key'],{encoding:'utf8'}).trim();
  const truth={
   about:'One row per case. Not for the dry run under examination. "new" is what the built Spool did; "old" is the invented company\'s old service by its documented rules.',
   productCommit:commit,period:setup.period,rows:results.flatMap(r=>r.rows),
   wholeProject:Object.fromEntries(names.map((name,i)=>[name,{notKept:results[i].notKept,rulesRefused:results[i].rulesRefused,logged:results[i].logged}])),brokenFile:await readBroken(resolve(root,'history/broken')),
  };
  if(wants('--write')){
   const {rows,...rest}=truth,head=JSON.stringify(rest,null,1).slice(0,-2);
   writeFileSync(truthFile,`${head},\n "rows": [\n${rows.map(r=>JSON.stringify(r)).join(',\n')}\n]\n}\n`);
   console.log(`Wrote ${rows.length} rows, measured on ${commit}`);
  }else{
   const kept=JSON.parse(readFileSync(truthFile,'utf8')),found=differences(kept,truth);
   for(const line of found)console.log(line);
   console.log(found.length?`${found.length} differences from truth.json (measured on ${kept.productCommit})`:`Same as truth.json on all ${kept.rows.length} rows; product at ${commit}`);
   process.exitCode=found.length?1:0;
  }
 }finally{rmSync(directory,{recursive:true,force:true})}
}
