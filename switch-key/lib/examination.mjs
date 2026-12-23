// The three histories, and the answer sheet each one leads to.
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {cases as main} from '../cases/index.mjs';
import {broken,nearlyEmpty} from '../cases/small.mjs';
import {readSetup} from './edge.mjs';
import {buildHistory} from './history.mjs';
import {oldService} from './old-service.mjs';

export const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const setup=readSetup(resolve(root,'setup.json'));
const papers={main,'nearly-empty':nearlyEmpty,broken};
export const names=Object.keys(papers);

export function paper(name) {
 const cases=papers[name],history=buildHistory(cases);
 return {name,cases,history,setup,old:oldService(history,setup)};
}

/** The old service's side of one case, in the same words as the measured side. */
export function oldSide({history,old},caseId) {
 const own=history.rows.filter(r=>r.caseId===caseId),issues=[...new Set(own.map(r=>r.issue))];
 return {
  issues:issues.map(id=>({id,state:old.issues.get(id).state,counted:old.issues.get(id).count})),
  told:old.notices.filter(n=>issues.includes(n.issue)).map(({at,channel,to,why})=>({at,channel,to,why})),
 };
}

export const answerRow=(name,sheet,item,measured)=>({
 id:item.id,history:name,kind:item.ordinary?'ordinary':'trap',title:item.title,...item.outside?{outsidePeriod:true}:{},
 events:sheet.history.rows.filter(r=>r.caseId===item.id).map(r=>r.id),
 old:oldSide(sheet,item.id),new:measured,better:item.better,why:item.why,
 source:item.reading?'reading':'measured',...item.reading?{reading:item.reading}:{},
 ...item.accept?{accept:item.accept,wrong:item.wrong}:{},
});
