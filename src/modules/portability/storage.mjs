import { metadataJson, loadInventory, clearInventory } from './object-inventory.mjs';
import { canonicalJson } from './hash.mjs';
import { editionSchemaMismatch, racedEditionSchema } from './edition-schema-error.mjs';
// Installed helpers and copied runtimes can coexist in one Worker. Share only
// constructor-issued identities, so arbitrary objects with code/status fields
// never become PortabilityError instances across that boundary.
const registry = Symbol.for('runeditrun.portability.errors.v1');
if (!Object.hasOwn(globalThis,registry)) Object.defineProperty(globalThis,registry,{value:new WeakMap()});
const errorCodes = globalThis[registry];
// A verifier's original machine code remains independent of mutable properties.
export const portabilityErrorCode = error => errorCodes.get(error);
export class PortabilityError extends Error {
  static [Symbol.hasInstance](error) { return errorCodes.has(error); }
  constructor(code, status=400) { super(code); this.code=code; this.status=status; errorCodes.set(this,code); }
}
export function insist(condition, code, status=400) { if (!condition) throw new PortabilityError(code,status); }
export async function editionSchemaBatch(db, schemaGuards, statements) {
  try { return await db.batch([...schemaGuards, ...statements]); }
  catch (error) {
    if (schemaGuards.length && racedEditionSchema(error)) throw new PortabilityError(editionSchemaMismatch, 409);
    throw error;
  }
}
export const quote = name => '"'+name.replaceAll('"','""')+'"';
export const statement = (db,sql,...values) => values.length ? db.prepare(sql).bind(...values) : db.prepare(sql);
export const all = async (db,sql,...values) => (await statement(db,sql,...values).all()).results;
export const run = (db,sql,...values) => statement(db,sql,...values).run();
export function guard(db,condition,...values) {
  return statement(db,`INSERT INTO rer_portability_guard(value) SELECT CASE WHEN (${condition}) THEN 1 ELSE 0 END`,...values);
}
export async function state(db) {
  await run(db,'INSERT OR IGNORE INTO rer_portability_state(id,source_identity) VALUES(1,?)',crypto.randomUUID());
  return statement(db,'SELECT * FROM rer_portability_state WHERE id=1').first();
}
export async function job(db,id,kind) {
  const row=await statement(db,'SELECT * FROM rer_portability_jobs WHERE id=?',id).first();
  insist(row && (!kind || row.kind===kind),'job_not_found',404);
  return loadInventory(db,{...row, metadata:JSON.parse(row.metadata)});
}
export function save(db,row) {
  return statement(db,'UPDATE rer_portability_jobs SET phase=?,completed=?,metadata=? WHERE id=?',row.phase,row.completed,metadataJson(row.metadata),row.id);
}
export function partStatements(db,id,part) {
  return partQueries(id,part).map(({sql,params})=>statement(db,sql,...params));
}
export function partQueries(id,part) {
  const json=canonicalJson(part), result=[{sql:'INSERT INTO rer_portability_parts VALUES(?,?,?)',params:[id,part.index,part.sha256]}];
  for(let i=0,segment=0;i<json.length;segment++) {
    let end=Math.min(i+32000,json.length);
    const last=json.charCodeAt(end-1),next=json.charCodeAt(end);
    if(last>=0xd800 && last<=0xdbff && next>=0xdc00 && next<=0xdfff) end--;
    result.push({sql:'INSERT INTO rer_portability_segments VALUES(?,?,?,?)',params:[id,part.index,segment,json.slice(i,end)]});i=end;
  }
  return result;
}
export async function readPart(db,id,index) {
  const rows=[];
  for(let offset=0;;offset+=64) {
    const page=await all(db,'SELECT data FROM rer_portability_segments WHERE job=? AND part=? ORDER BY segment LIMIT 64 OFFSET ?',id,index,offset);
    rows.push(...page);if(page.length<64)break;
  }
  insist(rows.length,'part_missing');
  return JSON.parse(rows.map(x=>x.data).join(''));
}
export async function* parts(db,id,count) { for(let i=0;i<count;i++) yield await readPart(db,id,i); }
export function stream(generator) {
  const iterator=generator[Symbol.asyncIterator]();
  return new ReadableStream({async pull(controller){try{const next=await iterator.next();if(next.done)controller.close();else controller.enqueue(next.value);}catch(e){controller.error(e);}},async cancel(){await iterator.return?.();}});
}
export function transferTables(row) { return Object.values(row.metadata.copies??{}).flatMap(name=>[name,name+'_meta']); }
export function dropCopyStatements(db,row) {
  // Exact names recorded when this job created its copies, never a prefix sweep.
  return transferTables(row).map(name=>db.prepare(`DROP TABLE IF EXISTS ${quote(name)}`));
}
/** A finished transfer keeps its receipt, not the archive: staged rows, stored parts and file names go. */
export function spentImportStatements(db,row) {
  const statements=[...dropCopyStatements(db,row),...clearInventory(db,row),statement(db,'DELETE FROM rer_portability_segments WHERE job=?',row.id)];
  for(const manifest of [row.metadata.manifest,row.metadata.restoreManifest])if(manifest)manifest.objects=[];
  delete row.metadata.leftOutObjects;
  return statements;
}
export function cleanCopyStatements(db,row) {
  return [...spentImportStatements(db,row),statement(db,'DELETE FROM rer_portability_parts WHERE job=?',row.id)];
}
export async function cleanCopies(db,row) {
  await db.batch(cleanCopyStatements(db,row));
}
