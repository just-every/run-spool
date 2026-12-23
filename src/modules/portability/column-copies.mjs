import { folded, identifier } from './generated.mjs';
import { canonicalJson } from './hash.mjs';
import { sqliteTokens } from './sqlite-tokens.mjs';
import { PortabilityError } from './storage.mjs';

const word=(token,value)=>token?.type==='keyword' && folded(token.value)===value;
const named=token=>token?.type==='quoted-identifier'?identifier({...token,quoted:true})
  : ['identifier','keyword'].includes(token?.type)?token.value:undefined;
const name=token=>folded(named(token)??'');
const operator=(token,value)=>token?.type==='operator' && token.value===value;

function readStatement(sql) {
  try { return sqliteTokens(sql); }
  catch(error) {
    if(error instanceof PortabilityError && error.code==='schema_mismatch:unsupported_sql')return [];
    throw error;
  }
}

function columnCopy([add,update,drop,rename]) {
  const alter=(s,verb)=>{
    const [a,b,table,c,...rest]=readStatement(s.sql);
    if(word(a,'alter') && word(b,'table') && name(table) && word(c,verb))return {table:name(table),rest};
  };
  const added=alter(add,'add'),dropped=alter(drop,'drop'),renamed=alter(rename,'rename');
  if(!added || dropped?.table!==added.table || renamed?.table!==added.table)return;
  const [temporary,...declaration]=word(added.rest[0],'column')?added.rest.slice(1):added.rest;
  const [original,...end]=word(dropped.rest[0],'column')?dropped.rest.slice(1):dropped.rest;
  if(!name(original) || !name(temporary) || name(original)===name(temporary) || end.length)return;
  const renamedColumn=word(renamed.rest[0],'column')?renamed.rest.slice(1):renamed.rest;
  if(renamedColumn.length!==3 || name(renamedColumn[0])!==name(temporary)
    || !word(renamedColumn[1],'to') || name(renamedColumn[2])!==name(original))return;
  const t=readStatement(update.sql);
  if(t.length!==6 || !word(t[0],'update') || name(t[1])!==added.table || !word(t[2],'set')
    || name(t[3])!==name(temporary) || !operator(t[4],'=') || name(t[5])!==name(original))return;
  return {table:added.table,column:name(original),temporary:name(temporary),declaration};
}

const declaredColumn=part=>['constraint','check','primary','unique','foreign'].some(value=>word(part[0],value))?'':name(part[0]);

function tableDefinition(sql) {
  const list=sqliteTokens(sql),open=list.findIndex(t=>operator(t,'(')),parts=[[]];
  if(open<0)return;
  let depth=0;
  for(let i=open+1;i<list.length;i++) {
    const t=list[i];
    if(operator(t,')') && !depth)return {parts,start:list[open].end,end:t.start};
    if(operator(t,')'))depth--;
    if(operator(t,'('))depth++;
    if(operator(t,',') && !depth)parts.push([]);
    else parts.at(-1).push(t);
  }
}

function columnDefinition(sql,column) {
  return tableDefinition(sql)?.parts.find(part=>declaredColumn(part)===column)?.slice(1);
}

const spelling=tokens=>canonicalJson(tokens.map(({type,value})=>[type,value]));
function constraints(tokens) {
  const plain=[],checks=[];
  for(let i=0,depth=0;i<tokens.length;i++) {
    const t=tokens[i],at=word(t,'constraint') && name(tokens[i+1])?i+2:i;
    if(!depth && word(tokens[at],'check') && operator(tokens[at+1],'(')) {
      let end=at+2,nested=1;
      for(;end<tokens.length && nested;end++) {
        if(operator(tokens[end],'('))nested++;
        if(operator(tokens[end],')'))nested--;
      }
      if(nested)return;
      checks.push(...tokens.slice(i,end));i=end-1;
    }else {
      if(!depth && ['references','primary','unique','generated','as'].some(value=>word(t,value)))return;
      plain.push(t);
      if(operator(t,'('))depth++;
      if(operator(t,')'))depth--;
    }
  }
  return {plain:spelling(plain),checks:checks.length?spelling(checks):undefined};
}

// SQLite allows UPDATE OF names that do not yet exist. An active trigger
// referencing the temporary name in its event can therefore affect the copy.
function firesOnCopy(sql,temporary) {
  const list=readStatement(sql);
  let at=word(list[1],'temp') || word(list[1],'temporary')?3:2;
  if(!word(list[0],'create') || !word(list[at-1],'trigger'))return true;
  if(word(list[at],'if') && word(list[at+1],'not') && word(list[at+2],'exists'))at+=3;
  if(!name(list[at++]))return true;
  if(operator(list[at],'.')){if(!name(list[at+1]))return true;at+=2;}
  if(word(list[at],'before') || word(list[at],'after'))at++;
  if(word(list[at],'instead') && word(list[at+1],'of'))at+=2;
  if(word(list[at],'insert') || word(list[at],'delete'))return false;
  if(!word(list[at],'update') || !word(list[at+1],'of'))return true;
  for(at+=2;at<list.length;at+=2) {
    if(!name(list[at]) || name(list[at])===temporary)return true;
    if(word(list[at+1],'on'))return false;
    if(!operator(list[at+1],','))return true;
  }
  return true;
}

export async function preservingColumnCopies(later,manifest,destination,replay) {
  const skipped=new Set(),copied=new Map(),candidates=[];
  if(!replay.statementSources)return {skipped,copied};
  for(let i=0;i+3<later.length;i++) {
    const block=later.slice(i,i+4);
    if(block[1].data?.verb!=='update' || block.some(s=>s.migration!==block[0].migration))continue;
    const shape=columnCopy(block);
    if(!shape)continue;
    const {table,column,declaration}=shape;
    const archived=manifest.find(t=>folded(t.name)===table),target=destination.find(t=>t.name===archived?.name);
    const old=archived?.columns.find(c=>folded(c.name)===column),next=target?.columns.find(c=>c.name===old?.name);
    if(!old || !next || old.pk || old.generated || canonicalJson(old)!==canonicalJson(next))continue;
    const original=columnDefinition(archived.sql,column),final=columnDefinition(target.sql,column);
    if(!original || !final)continue;
    const before=constraints(original),after=constraints(final),replacement=constraints(declaration);
    if(!before?.checks || !after || !replacement || before.checks===after.checks
      || before.plain!==after.plain || before.plain!==replacement.plain)continue;
    candidates.push({...shape,block,table:archived.name,column:old.name,original:spelling(original)});
    i+=3;
  }
  if(!candidates.length)return {skipped,copied};
  const snapshots=await replay.statementSources(candidates.map(({table,block:[{migration,index,sql}]})=>({table,migration,index,sql})));
  for(const [i,{table,column,temporary,block,original}] of candidates.entries()) {
    const source=snapshots[i],definition=source && columnDefinition(source.sql,folded(column));
    if(!definition || spelling(definition)!==original || source.triggers.some(sql=>firesOnCopy(sql,temporary)))continue;
    block.forEach(s=>skipped.add(s));
    if(!copied.has(table))copied.set(table,new Set());
    copied.get(table).add(column);
  }
  return {skipped,copied};
}

export function withoutCopiedColumns(sql,columns) {
  const {parts,start,end}=tableDefinition(sql);
  const omitted=new Set([...columns].map(folded));
  const kept=parts.filter(part=>!omitted.has(declaredColumn(part)));
  return sql.slice(0,start)+kept.map(part=>sql.slice(part[0].start,part.at(-1).end)).join(',')+sql.slice(end);
}
