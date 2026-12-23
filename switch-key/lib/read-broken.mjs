// What Spool's own reader of the old service's CSV says to each history file.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';

// The product's own source, bundled in memory: Node cannot follow its imports as they are written.
const {outputFiles:[code]}=await build({entryPoints:['src/domain/sentry-import/explore-csv.ts'],bundle:true,platform:'node',format:'esm',write:false,logLevel:'error'});
const {parseSentryExploreCsv}=await import('data:text/javascript;base64,'+Buffer.from(code.contents).toString('base64'));

function reads(path) {
 try{parseSentryExploreCsv(readFileSync(path,'utf8'),'pennywhistle');return 'read'}catch(error){return 'refused: '+error.message}
}

export function readBroken(folder) {
 const path=resolve(folder,'errors.csv'),lines=readFileSync(path,'utf8').trimEnd().split('\n');
 return {
  wholeFile:reads(path),
  goodFile:reads(resolve(folder,'../main/sentry/errors.csv')),
  eachRowAlone:lines.slice(1).map((line,i)=>({line:i+2,...one(lines[0],line)})),
 };
}

function one(header,line) {
 try{parseSentryExploreCsv(`${header}\n${line}\n`,'pennywhistle');return {says:'read'}}catch(error){return {says:'refused: '+error.message}}
}
