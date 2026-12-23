import { folded, identifier } from './generated.mjs';
import { schemaChange } from './migration-statements.mjs';
import { sqliteTokens } from './sqlite-tokens.mjs';

// Only a known suffix ran after the archived schema in this order. For a
// grouped/interleaved history or a runner without statement snapshots keep
// the full-history checks. Never cut the FK graph at the write: those actions
// still apply on the final schema even while restore has dropped its triggers.
export async function backfillSources({applied,unapplied,replay,statements,writes}) {
  const result=new Map();
  if(!replay.statementSources || new Set(applied).size!==applied.length ||
    unapplied.some((name,i)=>name!==applied[applied.length-unapplied.length+i]))return result;
  const requests=[...writes.values()].flat().filter(s=>s.data.verb!=='delete');
  if(!requests.length)return result;
  const snapshots=await replay.statementSources(requests.map(({migration,index,sql,data})=>({migration,index,sql,table:data.target})));
  // Only replace bounded trigger DDL. Unknown statements keep their old reach.
  const fixed=statements.filter(sql=>schemaChange(sql)!=='trigger');
  for(const [i,write] of requests.entries()) {
    const snapshot=snapshots[i];
    if(!snapshot?.allTriggers?.every(sql=>sql && schemaChange(sql)==='trigger'))continue;
    result.set(write,[...fixed,...snapshot.allTriggers]);
  }
  return result;
}

const name=t=>t?.type==='quoted-identifier'?folded(identifier({...t,quoted:true})):
  ['identifier','keyword'].includes(t?.type)?folded(t.value):undefined;

// A single unconditional assignment to an explicitly added, unarchived
// column. Subqueries may have their own predicates and argument lists.
// The caller checks reads, hidden keys, secret columns and competing writers.
export function newColumnBackfill(write,later,manifest) {
  const {target}=write.data;
  const [update,table,set,column,equals,...expression]=sqliteTokens(write.sql);
  const field=name(column),before=manifest.find(t=>folded(t.name)===target);
  if(update?.value!=='update' || name(table)!==target || set?.value!=='set' || !field || equals?.text!=='=' ||
    !expression.length || !before || before.columns.some(c=>folded(c.name)===field))return false;
  const archived=new Set(manifest.map(t=>folded(t.name)));
  let depth=0;
  for(const [i,token] of expression.entries()) {
    const word=name(token),next=expression[i+1];
    if(token.type==='variable' || ['current_date','current_time','current_timestamp'].includes(word))return false;
    // Require named archived sources and known scalar/aggregate calls. In
    // particular a table function or SQLite's own catalogue is not a source.
    if(['from','join','in'].includes(word) && next?.text!=='(' &&
      (!archived.has(name(next)) || expression[i+2]?.text==='.'))return false;
    if(word && next?.text==='(' && !['min','max','coalesce','ifnull','nullif','abs','length','lower','upper',
      'select','from','where','in','exists','and','or','not','when','then','else'].includes(word))return false;
    if(token.text==='(')depth++;
    if(token.text===')' && --depth<0)return false;
    if(!depth && (token.text===',' || ['from','where','returning','order','limit'].includes(name(token))))return false;
  }
  return depth===0 && later.slice(0,later.indexOf(write)).some(s=>{
    if(schemaChange(s.sql)!=='add column')return false;
    const [,,owner,add,first,next]=sqliteTokens(s.sql);
    return name(owner)===target && add?.value==='add' && name(first?.type==='keyword' && name(first)==='column'?next:first)===field;
  });
}
