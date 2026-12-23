import { purgeTransferJobs } from '../../auth/mail-restore-state.mjs';
import { all, statement, state, insist, quote } from './storage.mjs';
import { canonicalJson, sha256 } from './hash.mjs';
import { sidecar } from './copies.mjs';
import { leaveOutErased } from './erased-rows.mjs';
export async function tombstone(source,table,key) { return sha256(canonicalJson([source,table,key])); }
export const sourceIdentity=async db=>(await state(db)).source_identity;
/** A caller fencing many rows in one batch reads the source once and passes it. */
export async function erasureStatements(db,table,primaryKey,source) {
  source??=await sourceIdentity(db);
  const hash=await tombstone(source,table,primaryKey);
  return [statement(db,'INSERT OR IGNORE INTO rer_portability_journal VALUES(?,?)',source,hash),
    db.prepare('UPDATE rer_portability_state SET epoch=epoch+1 WHERE id=1'),
    statement(db,'INSERT INTO rer_portability_epochs SELECT source_identity,epoch FROM rer_portability_state WHERE id=1 ON CONFLICT(source) DO UPDATE SET epoch=MAX(epoch,excluded.epoch)')];
}
/** Redaction keeps a value-free row portable. Fence the source checkpoint instead
 * of banning that retained primary key from every future archive. */
export async function redactionStatements(db) {
  return erasureStatements(db,'rer_portability_state',{id:1});
}
export async function invalidateTransfersStatements(db) {
  const tables=await all(db,"SELECT name FROM sqlite_master WHERE type='table' AND (name GLOB 'rer_portability_snap_*' OR name GLOB 'rer_portability_stage_*')");
  return [...tables.map(x=>db.prepare(`DROP TABLE ${quote(x.name)}`)),db.prepare('DELETE FROM rer_portability_segments'),db.prepare('DELETE FROM rer_portability_parts'),
    ...await purgeTransferJobs(db),db.prepare('UPDATE rer_portability_state SET applying=0 WHERE id=1'),db.prepare('UPDATE rer_portability_state SET import_job=NULL WHERE id=1')];
}
export async function journal(db,source) {
  return (await all(db,'SELECT tombstone FROM rer_portability_journal WHERE source=? ORDER BY tombstone',source)).map(x=>x.tombstone);
}
// A complete later archive covers the erasures recorded up to its own epoch.
export async function checkEpoch(db,manifest,later) {
  const recorded=await statement(db,'SELECT epoch FROM rer_portability_epochs WHERE source=?',manifest.sourceIdentity).first();
  const s=await statement(db,'SELECT source_identity,epoch FROM rer_portability_state WHERE id=1').first();
  const known=typeof later?.records==='function' && later.sourceIdentity===manifest.sourceIdentity && Number.isSafeInteger(later.epoch)?Math.max(manifest.epoch,later.epoch):manifest.epoch;
  insist(known>=Math.max(recorded?.epoch??0,s?.source_identity===manifest.sourceIdentity?s.epoch:0),'erasure_epoch');
}
export async function fence(context,row,manifest,later) {
  const {db}=context,{copies}=row.metadata;
  await checkEpoch(db,manifest,later);
  if(later) insist(later.sourceIdentity===manifest.sourceIdentity && Number.isSafeInteger(later.epoch) && later.epoch>=manifest.epoch && Array.isArray(later.journal),'later_journal');
  const hashes=new Set([...manifest.journal,...await journal(db,manifest.sourceIdentity),...(later?.journal??[])]);
  insist([...hashes].every(x=>/^[a-f0-9]{64}$/.test(x)),'invalid_journal');
  // With the later archive's own rows, only what its erasures took is left out.
  if(typeof later?.records==='function' && later.epoch>manifest.epoch) {
    const names=table=>table.columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
    await leaveOutErased(context,row,{hashes,later,tombstoneOf:(table,item)=>{const pk=names(table);return tombstone(manifest.sourceIdentity,table.name,pk.length?Object.fromEntries(pk.map(c=>[c,item.row[c]])):{rowid:item.rowid});}});
    return {hashes:[...hashes],epoch:later.epoch};
  }
  // A later journal without rows cannot tell a redacted row from an older one, so
  // its redaction checkpoint refuses the entire older archive; an archive made
  // after redaction still carries its anonymous attribution rows.
  const checkpoint=await tombstone(manifest.sourceIdentity,'rer_portability_state',{id:1});
  if(later && hashes.has(checkpoint)) insist(manifest.epoch>=later.epoch,'erasure_epoch');
  for(const table of manifest.tables) {
    for(let offset=0;offset<table.count;offset+=500) {
      const rows=await all(db,`SELECT rer_portability_tombstone FROM ${quote(sidecar(copies[table.name]))} ORDER BY rer_portability_row_order LIMIT 500 OFFSET ?`,offset);
      for(const row of rows) {
        insist(!hashes.has(row.rer_portability_tombstone),'erased_row:'+table.name);
      }
    }
  }
  return {hashes:[...hashes],epoch:later?.epoch??manifest.epoch};
}
export function mergeJournal(db,manifest,checked) {
  return [...checked.hashes.map(h=>statement(db,'INSERT OR IGNORE INTO rer_portability_journal VALUES(?,?)',manifest.sourceIdentity,h)),
    statement(db,'INSERT INTO rer_portability_epochs VALUES(?,?) ON CONFLICT(source) DO UPDATE SET epoch=MAX(epoch,excluded.epoch)',manifest.sourceIdentity,checked.epoch),
    statement(db,'UPDATE rer_portability_state SET source_identity=?,epoch=? WHERE id=1',manifest.sourceIdentity,checked.epoch)];
}
