import { all, statement, quote, insist, save } from './storage.mjs';
import { bindCell, encodedRow, writableColumns } from './catalogue.mjs';
import { canonicalJson, sha256, unbase64 } from './hash.mjs';
import { copyRowid, readCopy, sidecar } from './copies.mjs';

// An older archive still holds people erased after it was made. The later
// archive of the same installation says who: its journal names the deleted rows,
// and its own rows show what each erasure removed or replaced. Restoring the
// older one leaves the deleted rows out and takes the replaced ones over.

/** Records that an erasure happened. The older archive cannot know them. */
const registries=['rer_erasure_operations','bs_retired','agent_door_retired_refs'];
/** An erased agent call gets a new key and keeps its decision. */
const identities={agent_door_calls:['decision_id']};
const importHistory=name=>name.startsWith('ik_');
const importErasures=['ik_d1_erased_sources','ik_d1_erased_targets','ik_d1_retirements'];
const mark=/"erasure_id"\s*:|\berased:[A-Za-z0-9-]{8,}/;
const secretsOf=(config,table)=>config.secretColumns[table.name]??[];
const primary=table=>table.columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
const keyOf=(table,row,rowid)=>{
  const columns=identities[table.name]??primary(table);
  return table.name+' '+canonicalJson(columns.length?Object.fromEntries(columns.map(c=>[c,row[c]])):{rowid});
};
function* leaves(value,depth=0) {
  if(typeof value==='string') {
    if(depth<8 && /^\s*[[{]/.test(value)){let parsed;try{parsed=JSON.parse(value);}catch{/* plain text */}if(parsed!==undefined){yield* leaves(parsed,depth+1);return;}}
    if(value)yield value;
  }else if(value && typeof value==='object') {
    if(typeof value.blob==='string' && Object.keys(value).length===1){yield* leaves(new TextDecoder().decode(unbase64(value.blob)),depth+1);return;}
    for(const [key,entry] of Object.entries(value)){if(key.includes('@'))yield key;yield* leaves(entry,depth+1);}
  }
}
const word=/[\p{L}\p{N}]+/gu,first=/[\p{L}\p{N}]/u;
const folded=text=>text.normalize('NFC').toLowerCase().trim();
const date=/^\d{4}-\d\d-\d\d([t ][\d:.]+(z|[+-]\d\d:?\d\d)?)?$/;
// A name, an address, a number to call or an id points at one person; a single
// short word such as a status does so only while no other row uses it.
const identifying=text=>text.includes('@') || text.length>=16 || (text.match(/\d/g)??[]).length>=6 || (text.match(word)??[]).length>1;

/** The values only the erased rows held, found again anywhere in a text at a word's start and end. */
class ErasedValues {
  constructor(){this.values=new Map();this.starts=new Map();}
  add(value,id=false) {
    const text=folded(value);
    if(text.length>=3 && text.length<=4000 && !date.test(text) && !/^[\d.,-]{1,5}$/.test(text) && first.test(text))this.values.set(text,this.values.get(text)||id);
  }
  /** Still in use elsewhere, so not what an erasure removed. */
  known(value,{word:single=false}={}) {
    const text=folded(value);if(!this.values.has(text) || this.values.get(text))return;
    if(!single || !identifying(text))this.values.delete(text);
  }
  index() {
    for(const value of this.values.keys()) {
      const start=value.search(first),text=value.slice(start),token=text.match(word)[0];
      if(!this.starts.has(token))this.starts.set(token,[]);
      this.starts.get(token).push(text);
    }
  }
  inText(value) {
    const text=folded(value);
    for(const found of text.matchAll(word))for(const candidate of this.starts.get(found[0])??[])
      if(text.startsWith(candidate,found.index) && !first.test(text[found.index+candidate.length]??''))return true;
    return false;
  }
  inRow(row){for(const text of leaves(row))if(this.inText(text))return true;return false;}
}

async function* staged(context,row,only) {
  for(const table of row.metadata.targets)if(!only || only(table))for(let offset=0;;offset+=500) {
    const page=await readCopy(context.db,table,row.metadata.copies[table.name],offset,500,true);
    for(const {row:raw,meta} of page)yield {table,meta,data:encodedRow(table,raw,secretsOf(context.config,table))};
    if(page.length<500)break;
  }
}
async function* laterRows(later,targets) {
  let manifest;
  for await(const record of later.records()) {
    if(record.kind==='manifest'){manifest=record;insist(manifest.sourceIdentity===later.sourceIdentity && manifest.epoch===later.epoch,'later_journal');}
    if(record.kind==='part')for(const item of record.items)if(item.kind==='row') {
      const table=targets.get(item.table);if(table)yield {table,item};
    }
  }
}
// The later row in the shape this installation restores, or undefined when it no longer fits.
function shaped(config,table,item) {
  const row=Object.create(null);
  for(const column of writableColumns(table)) {
    if(secretsOf(config,table).includes(column.name))continue;
    if(!Object.hasOwn(item.row,column.name))return;
    row[column.name]=item.row[column.name];
  }
  return row;
}
/** Statements in batches the local database accepts, in order. */
function writer(db) {
  let pending=[],bytes=0;
  const flush=async()=>{if(pending.length)await db.batch(pending);pending=[];bytes=0;};
  return {flush,async add(sql,...values){pending.push(statement(db,sql,...values));bytes+=canonicalJson(values.map(v=>v instanceof ArrayBuffer?v.byteLength:v)).length+values.reduce((n,v)=>n+(v instanceof ArrayBuffer?v.byteLength:0),0)+sql.length;if(pending.length>=200 || bytes>4*1024*1024)await flush();}};
}

export async function leaveOutErased(context,row,{hashes,later,tombstoneOf}) {
  const {db,config}=context,{copies,targets}=row.metadata,manifest=row.metadata.manifest;
  insist(!manifest.payloads.length,'erased_payload',409);
  const tables=new Map(targets.map(t=>[t.name,t])),values=new ErasedValues(),deleted=[];
  // What the deleted rows held.
  for await(const {table,meta,data} of staged(context,row))if(hashes.has(meta.rer_portability_tombstone)) {
    deleted.push({table,rowid:meta.rer_portability_copy_rowid});
    const ids=primary(table);
    for(const [column,cell] of Object.entries(data))for(const text of leaves(cell))values.add(text,ids.length===1 && ids[0]===column && identifying(text));
  }
  // Less what other rows of either archive also hold.
  const jobs=new Set();
  for await(const {table,meta,data} of staged(context,row)) {
    if(hashes.has(meta.rer_portability_tombstone))continue;
    if(table.name==='ik_jobs')jobs.add(data.id);
    if(importHistory(table.name))continue;
    const ids=primary(table);if(ids.length===1 && typeof data[ids[0]]==='string')values.known(data[ids[0]]);
    for(const text of leaves(data))values.known(text,{word:true});
  }
  const replaced=new Set(),retained=new Set(),held=new Set();let importsErased=false;
  for await(const {table,meta,data} of staged(context,row,t=>registries.includes(t.name)||importErasures.includes(t.name)))held.add(keyOf(table,data,meta.rer_portability_source_rowid));
  for await(const {table,item} of laterRows(later,tables)) {
    const key=keyOf(table,item.row,item.rowid);
    if(!importHistory(table.name))for(const text of leaves(item.row))values.known(text);
    if(importErasures.includes(table.name) && !held.has(key))importsErased=true;
    // An erasure that kept a row without its values names that row's table.
    if(table.name==='rer_erasure_operations' && !held.has(key))for(const entry of JSON.parse(item.row.retained??'[]'))retained.add(entry.table);
    if(Object.values(item.row).some(cell=>typeof cell==='string' && mark.test(cell)))replaced.add(key);
  }
  // A row kept without its values held some of them too: the older row's, less what is still in use.
  const former=new Map(),used=new Set(),still=new Set(),kept=new Set();
  if(replaced.size || retained.size)for await(const {table,meta,data} of staged(context,row,t=>!importHistory(t.name))) {
    const key=keyOf(table,data,meta.rer_portability_source_rowid);
    if(hashes.has(meta.rer_portability_tombstone) || !replaced.has(key) && !retained.has(table.name))continue;
    const texts=[...leaves(data)].map(folded).filter(identifying);former.set(key,texts);for(const text of texts)used.add(text);
  }
  if(former.size)for await(const {table,item} of laterRows(later,tables)) {
    if(importHistory(table.name))continue;
    const key=keyOf(table,item.row,item.rowid);if(former.has(key))kept.add(key);
    for(const text of leaves(item.row)){const value=folded(text);if(used.has(value))still.add(value);}
  }
  for(const key of kept)for(const text of former.get(key))if(!still.has(text))values.add(text);
  values.index();
  const wholeImports=table=>importsErased && importHistory(table.name);
  const review=new Map(),present=new Set();
  for await(const {table,meta,data} of staged(context,row)) {
    const key=keyOf(table,data,meta.rer_portability_source_rowid);
    if(registries.includes(table.name) || wholeImports(table))present.add(key);
    if(hashes.has(meta.rer_portability_tombstone))continue;
    const held=wholeImports(table) || values.inRow(data);
    if(held || replaced.has(key) || retained.has(table.name))review.set(key,{table,rowid:meta.rer_portability_copy_rowid,digest:await sha256(canonicalJson(data)),held});
  }
  const write=writer(db),left=Object.create(null),tail=new Map();let anonymous=0;
  const count=(table,n=1)=>{if(!importHistory(table.name))left[table.name]=(left[table.name]??0)+n;};
  const reference=Object.fromEntries(Object.entries(config.buckets).filter(([,spec])=>spec.objectReferences).map(([bucket,spec])=>[spec.objectReferences.table,{bucket,column:spec.objectReferences.keyColumn}]));
  const objectKeys=new Set(manifest.objects.map(o=>canonicalJson([o.bucket,o.key])));
  const restorable=(table,data)=>{const ref=reference[table.name];return !ref || data[ref.column]===null || data[ref.column]===undefined || objectKeys.has(canonicalJson([ref.bucket,data[ref.column]]));};
  const cells=(table,data)=>writableColumns(table).map(c=>secretsOf(config,table).includes(c.name)?null:bindCell(data[c.name]));
  for await(const {table,item} of laterRows(later,tables)) {
    const key=keyOf(table,item.row,item.rowid),entry=review.get(key),data=shaped(config,table,item),copy=copies[table.name];
    if(entry) {
      if(!data || !restorable(table,data))continue;
      review.delete(key);
      if(await sha256(canonicalJson(data))===entry.digest)continue;
      await write.add(`UPDATE ${quote(copy)} SET ${writableColumns(table).map(c=>quote(c.name)+'=?').join(',')} WHERE ${copyRowid(table)}=${entry.rowid}`,...cells(table,data));
      await write.add(`UPDATE ${quote(sidecar(copy))} SET rer_portability_tombstone=? WHERE rer_portability_copy_rowid=${entry.rowid}`,await tombstoneOf(table,item));
      if(!importHistory(table.name))anonymous++;
      continue;
    }
    // Import history is one linked record per job: a rewritten job comes over whole.
    const added=registries.includes(table.name) || wholeImports(table) && (importErasures.includes(table.name) || jobs.has(item.row.job_id));
    if(!added || present.has(key) || !data)continue;
    if(!tail.has(copy)) {
      const [last]=await all(db,`SELECT COALESCE(MAX(rer_portability_row_order),-1) AS position,COALESCE(MAX(rer_portability_copy_rowid),0) AS rowid FROM ${quote(sidecar(copy))}`);
      tail.set(copy,last);
    }
    const last=tail.get(copy);last.position++;last.rowid++;
    await write.add(`INSERT INTO ${quote(copy)} (${copyRowid(table)},${writableColumns(table).map(c=>quote(c.name)).join(',')}) VALUES(${last.rowid}${',?'.repeat(writableColumns(table).length)})`,...cells(table,data));
    await write.add(`INSERT INTO ${quote(sidecar(copy))} VALUES(?,?,?,?)`,last.position,last.rowid,item.rowid??null,await tombstoneOf(table,item));
  }
  const remove=async(table,rowid)=>{
    await write.add(`DELETE FROM ${quote(copies[table.name])} WHERE ${copyRowid(table)}=${rowid}`);
    await write.add(`DELETE FROM ${quote(sidecar(copies[table.name]))} WHERE rer_portability_copy_rowid=${rowid}`);
  };
  // The rows the journal names go last: an interrupted pass can still read them.
  for(const entry of review.values())if(entry.held){count(entry.table);await remove(entry.table,entry.rowid);}
  for(const entry of deleted){count(entry.table);await remove(entry.table,entry.rowid);}
  await write.flush();
  // Rows that belong to one that was left out go with it, as a deletion would take them.
  for(let changed=true;changed;) {
    changed=false;
    for(const table of targets) {
      const links=Map.groupBy(await all(db,`PRAGMA foreign_key_list(${quote(table.name)})`),link=>link.id);
      for(const link of links.values()) {
        const parent=targets.find(t=>t.name.toLowerCase()===link[0].table.toLowerCase());if(!parent)continue;
        const to=link.map((part,i)=>part.to??primary(parent)[i]),copy=quote(copies[table.name]);
        const orphan=`${link.map(part=>`c.${quote(part.from)} IS NOT NULL`).join(' AND ')} AND NOT EXISTS(SELECT 1 FROM ${quote(copies[parent.name])} p WHERE ${link.map((part,i)=>`p.${quote(to[i])}=c.${quote(part.from)}`).join(' AND ')})`;
        if(link[0].on_delete==='SET NULL') {
          await db.prepare(`UPDATE ${copy} AS c SET ${link.map(part=>quote(part.from)+'=NULL').join(',')} WHERE ${orphan}`).run();continue;
        }
        const rows=await all(db,`SELECT c.${copyRowid(table)} AS rowid FROM ${copy} c WHERE ${orphan}`);
        for(const {rowid} of rows){count(table);await remove(table,rowid);}
        if(rows.length){changed=true;await write.flush();}
      }
    }
  }
  const counts=await db.batch(targets.flatMap(table=>{const meta=quote(sidecar(copies[table.name])),ordered=quote(sidecar(copies[table.name])+'_kept');
    // Restoring counts on row positions without gaps.
    return [db.prepare(`CREATE TABLE ${ordered} AS SELECT ROW_NUMBER() OVER(ORDER BY rer_portability_row_order)-1 AS rer_portability_row_order,rer_portability_copy_rowid,rer_portability_source_rowid,rer_portability_tombstone FROM ${meta}`),
      db.prepare(`DROP TABLE ${meta}`),db.prepare(`ALTER TABLE ${ordered} RENAME TO ${meta}`),db.prepare(`SELECT COUNT(*) AS n FROM ${meta}`)];}));
  row.metadata.stagedCounts=Object.fromEntries(targets.map((table,i)=>[table.name,counts[i*4+3].results[0].n]));
  delete row.metadata.safetyProgress;
  // A file goes when no row that stays names it, or when its key names the person.
  const named=new Map();
  for(const [table,{bucket,column}] of Object.entries(reference))named.set(bucket,new Set((await all(db,`SELECT DISTINCT ${quote(column)} AS key FROM ${quote(copies[table])}`)).map(x=>x.key)));
  const files=manifest.objects.filter(o=>named.has(o.bucket)?!named.get(o.bucket).has(o.key):values.inText(o.key)).map(({bucket,key})=>({bucket,key}));
  const before=row.metadata.leftOut;
  row.metadata.leftOut={tables:Object.entries(left).map(([name,records])=>({name,records:records+(before?.tables.find(t=>t.name===name)?.records??0)})).concat(before?.tables.filter(t=>!left[t.name])??[]).sort((a,b)=>a.name<b.name?-1:1),
    files:files.length,anonymous:anonymous+(before?.anonymous??0)};
  row.metadata.leftOutObjects=files;
  await save(db,row).run();
}
/** The archive's files without those that belonged to rows left out. */
export function restoredObjects(row) {
  const objects=row.metadata.manifest.objects;if(!row.metadata.leftOutObjects?.length)return objects;
  const left=new Set(row.metadata.leftOutObjects.map(o=>canonicalJson([o.bucket,o.key])));
  return objects.filter(o=>!left.has(canonicalJson([o.bucket,o.key])));
}
