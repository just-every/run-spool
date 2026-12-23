import { editionSchemaGuards } from './edition-schema.mjs';
import { editionSchemaMismatch } from './edition-schema-error.mjs';
import { prepareInventory, metadataJson, inventoryStatements } from './object-inventory.mjs';
import { libraryMigrations } from './library-history.mjs';
import { all, statement, state, guard, job, save, partQueries, parts, readPart, spentImportStatements, cleanCopyStatements, quote, stream, insist, run, editionSchemaBatch, portabilityErrorCode } from './storage.mjs';
import { stagePart } from './import-staging.mjs';
import { normalizeStaged } from './import-safety.mjs';
import { ensureImportLeases, createImportLease, importLeaseStatus, importRunning, withImportLease } from './import-lease.mjs';
import { refuseProviderData } from './provider-data.mjs';
import { refusePolicyApprovals } from './policy-data.mjs';
import { refuseDevData } from './dev-data.mjs';
import { catalogue, validateRow, bindCell, writableColumns } from './catalogue.mjs';
import { localAuthorityTables, platformTable, restorableManifest } from './bookkeeping.mjs';
import { withoutAbsentExcludedObjects } from './snapshot-objects.mjs';
import { canonicalJson, unbase64 } from './hash.mjs';
import { checkManifest, checkPart, ContentVerifier, ArchiveVerifier } from './format.mjs';
import { checkEpoch, fence, mergeJournal, tombstone } from './journal.mjs';
import { writeObject } from './payloads.mjs';
import { createCopy,sidecar,readCopy,restoreCopy } from './copies.mjs';
import { excludedDependentGuards, seededCondition } from './restore-safety.mjs';
import { emptyDestination } from './restore-empty.mjs';
import { firstRunCondition, restoredFirstRun } from './first-run-safety.mjs';
import { additiveBridge, sameSchemaMigrations, verifiedLegacySchema } from './bridge.mjs';
import { replayStatements } from './backfills.mjs';
import { checkArchivedLedgers, archivedHistory, archivedLedgerTables, ledgerReader, matchMigrationLedger, readLedger } from './ledgers.mjs';
import { transferHistory } from './owner-history.mjs';
import { legacyEmptyGuards, legacyAuditStatements, requireLegacyEmpty } from './legacy-safety.mjs';
import { checkReferences } from './references.mjs';
import { restoredObjects } from './erased-rows.mjs';
import { rebuildDerivedStatements } from './derived.mjs';
import { restoredStaffHold, withTriggers } from './restored-staff.mjs';
import { sealedRowsToReopen, unverifySealedColumns } from './installation-seals.mjs';
const acceptedUpgrade=(config,manifest)=>manifest.migrationLedger?.origin==='d1_migrations'?undefined:config.acceptedSchemas[manifest.schema];
// ledgers: the rows of each migration ledger table the archive carries, as the
// caller read them from it ({table:rows}); uploadPart binds them to its parts.
export async function createImport(context,manifest,actor='direct',legacyRecovery,ledgers,acknowledgeUnverifiedSchemaObjects=false,id=crypto.randomUUID(),later) {
  if (legacyRecovery) insist(legacyRecovery.acknowledgedUnverifiedMetadata===true,'legacy_acknowledgement_required',409);
  const {db,buckets}=context;await checkManifest(manifest);checkArchivedLedgers(manifest,ledgers);
  insist(manifest.product===context.config.product,'wrong_product');
  // An already-stale backup cannot become restorable. Refuse before schema
  // inventory, staging copies and part uploads; fence checks again at finalize.
  await checkEpoch(db,manifest,later);
  // Explicit schema upgrades can reconcile rows, but cannot attest an interrupted deployment.
  const {config,ledger:historyLedger,migrations}=await transferHistory(context),ledger=historyLedger?.entries;
  const original=manifest;manifest=await restorableManifest(original,{canonical:true});
  const skippedTables=original.tables.filter(table=>platformTable(table.name)).map(table=>table.name);
  const cat=await catalogue(db,config),upgrade=acceptedUpgrade(config,original);
  manifest=await withoutAbsentExcludedObjects(manifest,cat,config);
  const legacy=original.version===2 && manifest.schemaObjects===undefined;
  // An explicit acknowledgment keeps its existing recovery semantics. Without
  // it, legacy v2 needs positive replay evidence for its recorded schema and
  // the complete destination. The ordinary bridge then checks later migrations.
  const unverified=legacy && acknowledgeUnverifiedSchemaObjects===true;
  const verifyingLegacy=legacy && !unverified && !legacyRecovery;
  const history=()=>archivedHistory(original,ledgers,{allowOlderShape:unverified || verifyingLegacy});
  const verified=(verifyingLegacy || (!legacy && manifest.schema!==cat.identity)) && await verifiedLegacySchema(ledger??[],manifest,cat,migrations,history);
  insist(!legacy || legacyRecovery || unverified || verified,'schema_mismatch:legacy_schema',409);
  if(verified)manifest={...manifest,schema:verified};
  if(unverified)for(const table of manifest.tables) {
    const target=cat.tables.find(t=>t.name===table.name);
    insist(target,'schema_mismatch:table:'+table.name,409);
    for(const column of table.columns)insist(target.columns.some(c=>canonicalJson(c)===canonicalJson(column)),'schema_mismatch:column:'+table.name+':'+column.name,409);
    insist(table.dependencies.every(d=>target.dependencies.includes(d)),'schema_mismatch:dependencies:'+table.name,409);
  }
  const same=manifest.schema===cat.identity;
  const {replays,...bridge}=unverified?await additiveBridge(db,historyLedger,manifest,cat,migrations,history,legacyRecovery,true):upgrade?{}:same?(await sameSchemaMigrations(db,historyLedger,manifest,cat,migrations,history)??{}):await additiveBridge(db,historyLedger,manifest,cat,migrations,history,legacyRecovery);
  // Finalize checks object references on the staged rows; a later migration
  // replayed into a reference table would publish rows that check never saw.
  const referenced=replays?.find(r=>Object.values(config.buckets).some(spec=>spec.objectReferences?.table===r.table));
  insist(!referenced,'schema_mismatch:migration_data:'+referenced?.migration);
  if(!bridge.fromSchema)insist(canonicalJson(manifest.tables.map(x=>x.name))===canonicalJson(cat.tables.map(x=>x.name)),'table_inventory');
  if(!upgrade && !bridge.fromSchema)for(const table of manifest.tables) {
    const target=cat.tables.find(t=>t.name===table.name);
    insist(canonicalJson(table.columns)===canonicalJson(target.columns) && canonicalJson(table.dependencies)===canonicalJson(target.dependencies),'column_inventory');
  }
  // Bridged tables stage and restore only the archived columns; the destination
  // supplies defaults for later columns and leaves later tables empty.
  const targets=cat.tables.map(t=>bridge.columns?.[t.name]?{...t,columns:manifest.tables.find(x=>x.name===t.name).columns,added:bridge.columns[t.name]}:t);
  insist(canonicalJson(manifest.excludedColumns)===canonicalJson(config.secretColumns),'secret_inventory');
  insist(canonicalJson(manifest.requiredConfiguration)===canonicalJson(config.requiredConfiguration),'configuration_inventory');
  for(const o of manifest.objects) insist(buckets[o.bucket] && config.buckets[o.bucket] && o.key.startsWith(config.buckets[o.bucket].prefix??''),'bucket_inventory');
  insist(canonicalJson(manifest.payloads.map(x=>x.name))===canonicalJson(Object.keys(config.extraPayloads).sort()),'payload_inventory');
  if(unverified)await destinationState({...context,config,migrations},{metadata:{targets:cat.tables,manifest:original}});
  await ensureImportLeases(db);
  const previous=(await state(db)).import_job;
  if(previous) {
    if(!(await importLeaseStatus(db,await job(db,previous,'import'))).stale)throw await importRunning(db,previous);
    await abortImport(context,previous,{staleOnly:true});
  }
  const copies=Object.fromEntries(targets.map((t,i)=>[t.name,'rer_portability_stage_'+id.replaceAll('-','')+'_'+i]));
  const row={id,kind:'import',actor,phase:'staging',completed:0,metadata:{manifest:original,...(config.editionSchema?{editionSchema:config.editionSchema}:{}),...(unverified?{schemaUnverified:{reason:'acknowledged recovery of a version 2 archive without schemaObjects',sourceIdentity:original.sourceIdentity,exportedAt:original.exportedAt,acknowledgedAt:new Date().toISOString()}}:{}),...(skippedTables.length?{restoreManifest:manifest,skippedTables}:{}),copies,targets,...(config.installationSeals ? {declaredSeals:config.installationSeals.map(({table,column})=>({table,column}))} : {}),triggers:cat.triggers,...(bridge.fromSchema?{bridge}:{}),...(replays?{replays}:{}),...(legacyRecovery?{legacyRecovery}: {}),...(ledgers?{ledgers}:{})}};
  prepareInventory(row);
  try {
    await editionSchemaBatch(db,cat.schemaGuards,[guard(db,'(SELECT import_job FROM rer_portability_state WHERE id=1) IS NULL'),
      statement(db,'UPDATE rer_portability_state SET import_job=?,applying=? WHERE id=1',id,unverified?1:0),
      ...targets.flatMap(t=>createCopy(db,t,copies[t.name])),
      statement(db,'INSERT INTO rer_portability_jobs(id,kind,actor,phase,metadata) VALUES(?,?,?,?,?)',id,'import',actor,row.phase,metadataJson(row.metadata)),...inventoryStatements(db,row),createImportLease(db,id),db.prepare('DELETE FROM rer_portability_guard')]);
  }catch(e){if(portabilityErrorCode(e)===editionSchemaMismatch)throw e;const running=(await state(db)).import_job;if(running)throw await importRunning(db,running);throw e;}
  return id;
}
export async function uploadPart(context,id,index,part) {
  return withImportLease(context,id,leased=>uploadLeasedPart(leased,id,index,part));
}
async function uploadLeasedPart(context,id,index,part) {
  const {db,config}=context,row=await job(db,id,'import');await checkPart(part,index,config.partBytes);
  const previous=await statement(db,'SELECT sha256 FROM rer_portability_parts WHERE job=? AND idx=?',id,index).first();
  if(previous){insist(previous.sha256===part.sha256,'part_conflict',409);return importStatus(context,id,{includeLease:false});}
  insist(row.phase==='staging','import_phase',409);insist(index===row.completed && index<row.metadata.manifest.partCount,'part_order',409);
  const inserts=[],groups=new Map(),manifest=row.metadata.manifest,upgrade=acceptedUpgrade(config,manifest);
  for(const item of part.items) {
    if(item.kind==='row') {
      const table=manifest.tables.find(x=>x.name===item.table);insist(table && Number.isSafeInteger(item.index) && item.index>=0 && item.index<table.count,'row_inventory');
      validateRow(table,item.row,manifest.excludedColumns[table.name]??[]);
      if(row.metadata.ledgers?.[table.name])insist(canonicalJson(item.row)===canonicalJson(row.metadata.ledgers[table.name][item.index]),'ledger_inventory');
      if(platformTable(table.name))continue;
      const target=row.metadata.targets.find(x=>x.name===table.name);
      const data=upgrade?upgrade.upgradeRow(table.name,structuredClone(item.row)):item.row;
      insist(!(data instanceof Promise),'upgrade_row_must_be_pure');validateRow(target,data,config.secretColumns[table.name]??[]);
      const columns=writableColumns(target);
      const values=columns.map(c=>bindCell(config.secretColumns[table.name]?.includes(c.name)?null:data[c.name]));
      const pk=table.columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk);
      if(!pk.length)insist(Number.isSafeInteger(item.rowid),'rowid_inventory');
      const key=pk.length?Object.fromEntries(pk.map(c=>[c.name,item.row[c.name]])):{rowid:item.rowid};
      const hash=await tombstone(manifest.sourceIdentity,table.name,key);
      if(!groups.has(table.name))groups.set(table.name,{columns:columns.map(c=>quote(c.name)).join(','),rows:[],metadata:[]});
      groups.get(table.name).rows.push(values);
      groups.get(table.name).metadata.push([item.index,item.rowid??null,hash]);
    }else{
      insist(['object','payload'].includes(item.kind) && Number.isSafeInteger(item.offset) && item.offset>=0,'binary_inventory');
      const entry=item.kind==='object'?manifest.objects.find(x=>x.bucket===item.bucket && x.key===item.key):manifest.payloads.find(x=>x.name===item.name);
      insist(entry && item.offset+unbase64(item.data).length<=entry.size,'binary_inventory');
    }
  }
  const stagedCounts=Object.assign(Object.create(null),row.metadata.stagedCounts);
  for(const [table,group] of groups) {
    const width=group.rows[0].length,count=Math.min(30,Math.floor(100/width));
    insist(count>0,'unsupported_restore_width:'+table);
    const copy=row.metadata.copies[table],first=(stagedCounts[table]??0)+1;
    for(let start=0;start<group.rows.length;start+=count) {
      const chunk=group.rows.slice(start,start+count);
      inserts.push({sql:`INSERT INTO ${quote(copy)} (${group.columns}) VALUES${chunk.map(()=> '('+Array(width).fill('?').join(',')+')').join(',')}`,params:chunk.flat()});
      inserts.push({sql:`INSERT INTO ${quote(sidecar(copy))} VALUES${chunk.map((_,i)=>`(?,${first+start+i},?,?)`).join(',')}`,params:group.metadata.slice(start,start+count).flat()});
    }
    stagedCounts[table]=first-1+group.rows.length;
  }
  try{await stagePart(context,row,part,[...inserts,...partQueries(id,part).slice(1)],stagedCounts);}
  catch(e){const duplicate=await statement(db,'SELECT sha256 FROM rer_portability_parts WHERE job=? AND idx=?',id,index).first();if(!duplicate || duplicate.sha256!==part.sha256)throw e;}
  return importStatus(context,id,{includeLease:false});
}
const binaryKey=entry=>canonicalJson(entry.bucket===undefined?['payload',entry.name]:['object',entry.bucket,entry.key]);
function binaryStream(entry,indexes,read) {
  const selected=indexes.get(binaryKey(entry));insist(selected,'binary_inventory');
  return stream((async function*(){
    for(const index of selected)for(const item of (await read(index)).items) {
      if(entry.bucket===undefined?item.kind==='payload' && item.name===entry.name:item.kind==='object' && item.bucket===entry.bucket && item.key===entry.key)yield unbase64(item.data);
    }
  })());
}
async function bucketsEmpty(context,row) {
  const owned=await all(context.db,'SELECT bucket,key FROM rer_portability_owned WHERE job=?',row.id);
  for(const [name,spec] of Object.entries(context.config.buckets)) {
    let cursor;
    do {const page=await context.buckets[name].list({prefix:spec.prefix??'',cursor});
      insist(page.objects.every(o=>owned.some(x=>x.bucket===name && x.key===o.key)),'bucket_not_empty:'+name,409);
      cursor=page.truncated?page.cursor:undefined;
    }while(cursor);
  }
}
async function destinationState(context,row) {
  const state=await emptyDestination(context,row.metadata.targets);
  const archived=state.seeded.filter(s=>row.metadata.manifest.tables.some(t=>t.name===s.name)).map(s=>s.name);
  return {...state,replaced:[...state.replaceable,...archived]};
}
async function removeOwned(context,id) {
  const owned=await all(context.db,'SELECT bucket,key FROM rer_portability_owned WHERE job=?',id);
  for(const o of owned)await context.buckets[o.bucket].delete(o.key);
  await run(context.db,'DELETE FROM rer_portability_owned WHERE job=?',id);
}
export async function finalizeImport(context,id,options={}) {
  if((await job(context.db,id,'import')).phase==='complete')return importStatus(context,id);
  return withImportLease(context,id,leased=>finalizeLeasedImport(leased,id,options));
}
async function finalizeLeasedImport(context,id,{contentHash,archiveHash,laterJournal}={}) {
  const {db,config}=context,row=await job(db,id,'import');
  if(row.phase==='complete')return importStatus(context,id);
  insist(['staging','applying'].includes(row.phase),'import_phase',409);
  insist(row.metadata.editionSchema===config.editionSchema,editionSchemaMismatch,409);
  const schemaGuards=await editionSchemaGuards(db,config);
  const manifest=row.metadata.manifest;insist(row.completed===manifest.partCount,'parts_missing');
  const verifier=new ContentVerifier(manifest),archive=new ArchiveVerifier(manifest),binaryIndexes=new Map();let index=0;
  // Rebuild from the fully verified parts on every finalize, including resume.
  // Keep only part positions: object reads must not rescan unrelated bytes.
  for await(const part of parts(db,id,row.completed)){
    await checkPart(part,index,config.partBytes);archive.add(part);
    for(const item of part.items){
      verifier.add(item);
      if(item.kind==='object'||item.kind==='payload'){
        const key=binaryKey(item),selected=binaryIndexes.get(key)??[];
        if(selected.at(-1)!==index)selected.push(index);
        binaryIndexes.set(key,selected);
      }
    }
    index++;
  }
  const digest=verifier.digest();if(contentHash!==undefined)insist(contentHash===digest,'content_checksum');
  insist(archiveHash===archive.digest(),'archive_checksum',409);
  const checked=await fence(context,row,row.metadata.restoreManifest??manifest,laterJournal);
  const objects=restoredObjects(row);
  if(row.metadata.legacyRecovery)await requireLegacyEmpty(context,row.metadata.legacyRecovery);
  const {seeded,replaceable,replaced,firstRun}=await destinationState(context,row);
  const empty=row.metadata.targets.filter(t=>!replaceable.includes(t.name) && !seeded.some(s=>s.name===t.name));
  // Clear local mail authority and outstanding Business grants in the same guarded replacement transaction.
  // Keep consumed claim history and protect unrelated cascading dependents.
  const localAuthority = await all(db, "SELECT name FROM sqlite_master WHERE type='table' AND name COLLATE NOCASE IN (?,?,?) ORDER BY name", ...localAuthorityTables);
  const dependentGuards=await excludedDependentGuards(db,[...row.metadata.targets,...localAuthority],[...replaced,...localAuthority.map(t=>t.name)]);
  await bucketsEmpty(context,row);
  await refuseDevData(db,row.metadata.copies,row.metadata.targets);
  await refuseProviderData(db,row.metadata.copies,row.metadata.targets);
  await refusePolicyApprovals(db,row.metadata.copies);
  await normalizeStaged(context,row);
  await refusePolicyApprovals(db,row.metadata.copies);
  // The rows publication restores may name only this archive's objects, in their namespace.
  await checkReferences(context,row.metadata.copies,objects);
  if(config.validateStaged) {
    const read=async table=>{insist(row.metadata.copies[table],'staged_table:'+table);const target=row.metadata.targets.find(t=>t.name===table);return (await readCopy(db,target,row.metadata.copies[table],0,row.metadata.manifest.tables.find(t=>t.name===table)?.count??0)).map(x=>x.row);};
    insist(await config.validateStaged({db,tables:{...row.metadata.copies},read,manifest:{...manifest,objects}})!==false,'staged_validation');
  }
  // Restored ciphertext from another installation-key era is kept and named.
  const sealStatus=await sealedRowsToReopen(db,row.metadata,config);
  delete row.metadata.installationKeyReopen;
  delete row.metadata.installationKeyInventoryUnknown;
  Object.assign(row.metadata,sealStatus);
  row.phase='applying';
  await editionSchemaBatch(db,schemaGuards,[guard(db,'(SELECT import_job FROM rer_portability_state WHERE id=1)=?',id),db.prepare('UPDATE rer_portability_state SET applying=1 WHERE id=1'),save(db,row),db.prepare('DELETE FROM rer_portability_guard')]);
  // Grouped objects often share a part. Keep one immutable part during this
  // leased finalize, rather than rereading its bytes for every small object.
  let cached;
  const readBinaryPart=async index=>{
    if(cached?.index!==index)cached=await readPart(db,id,index);
    return cached;
  };
  const applying=structuredClone(row.metadata);
  try {
    for(const object of objects) {
      await run(db,'INSERT OR IGNORE INTO rer_portability_owned VALUES(?,?,?)',id,object.bucket,object.key);
      await writeObject(context.buckets[object.bucket],object,binaryStream(object,binaryIndexes,readBinaryPart));
      const stored=await context.buckets[object.bucket].get(object.key);insist(stored,'object_write_failed');
      // Read back independently, including multipart results, before the commit.
      const hash=new (await import('./hash.mjs')).StreamHash();const reader=stored.body.getReader();
      for(;;){const {value,done}=await reader.read();if(done)break;hash.update(value);}reader.releaseLock();
      insist(hash.digest()===object.sha256,'object_write_checksum');
    }
    for(const payload of manifest.payloads)await config.extraPayloads[payload.name].consume(binaryStream(payload,binaryIndexes,readBinaryPart),payload);
    const derived=await rebuildDerivedStatements(db,config);
    const staff=config.restoredStaffAdmission==='seed'?null:await restoredStaffHold(db,row.metadata.targets,row.metadata.copies);
    row.phase='complete';row.metadata.contentHash=digest;if(staff?.held)row.metadata.heldStaff=staff.held;if(staff?.removed)row.metadata.removedStaff=staff.removed;
    if(row.metadata.schemaUnverified)row.metadata.schemaUnverified.archiveHash=archiveHash;
    const spent=spentImportStatements(db,row);
    await editionSchemaBatch(db,schemaGuards,[db.prepare('PRAGMA defer_foreign_keys=ON'),...empty.map(t=>guard(db,`NOT EXISTS(SELECT 1 FROM ${quote(t.name)})`)),...seeded.map(t=>guard(db,...(t.firstRun?firstRunCondition(t):seededCondition(t)))),...dependentGuards,...legacyEmptyGuards(db,row),
      guard(db,'NOT EXISTS(SELECT 1 FROM rer_portability_epochs WHERE source=? AND epoch>?) AND NOT EXISTS(SELECT 1 FROM rer_portability_state WHERE source_identity=? AND epoch>?)',manifest.sourceIdentity,checked.epoch,manifest.sourceIdentity,checked.epoch),
      ...row.metadata.targets.map(t=>guard(db,`NOT EXISTS(SELECT 1 FROM ${quote(sidecar(row.metadata.copies[t.name]))} s JOIN rer_portability_journal j ON j.source=? AND j.tombstone=s.rer_portability_tombstone)`,manifest.sourceIdentity)),
      ...row.metadata.triggers.map(t=>db.prepare(`DROP TRIGGER ${quote(t.name)}`)),
      ...localAuthority.map(t=>db.prepare(`DELETE FROM ${quote(t.name)}`)),
      ...replaced.map(t=>db.prepare(`DELETE FROM ${quote(t)}`)),...restoredFirstRun(db,row.metadata.targets.map(t=>t.name),firstRun),
      ...row.metadata.targets.flatMap(t=>restoreCopy(db,t,row.metadata.copies[t.name])),...unverifySealedColumns(db,sealStatus.installationKeyReopen),save(db,row),...replayStatements(db,row),
      ...withTriggers(db,row.metadata.triggers,staff?.statements??[]),...derived,...mergeJournal(db,manifest,checked),...legacyAuditStatements(db,row),
      // Publication and removal of this import's scratch and archive copy commit
      // together. A lost acknowledgement still finds a complete job with neither
      // left behind; the part checksums stay for a retried upload.
      ...spent,
      db.prepare('UPDATE rer_portability_state SET import_job=NULL,applying=0 WHERE id=1'),db.prepare('DELETE FROM rer_portability_guard')]);
  }catch(e){
    // D1 may have committed even when its acknowledgement failed.
    if((await job(db,id)).phase==='complete')return importStatus(context,id);
    if(!await context.importLease.owned())throw new (await import('./storage.mjs')).PortabilityError('import_lease_expired',409);
    row.metadata=applying;
    await removeOwned(context,id);row.phase='staging';await db.batch([save(db,row),statement(db,'UPDATE rer_portability_state SET applying=? WHERE id=1',row.metadata.schemaUnverified?1:0)]);
    // An owner write between the read and the commit rolls back the batch.
    // Recheck to report the same named refusal as the ordinary empty check.
    if(portabilityErrorCode(e)!==editionSchemaMismatch && seeded.some(t=>t.firstRun))await destinationState(context,row);
    throw e;
  }
  return importStatus(context,id);
}
// Upload receipts stay idempotent; the status door exposes the moving lease.
export async function importStatus(context,id,{includeLease=true}={}) {
  const row=await job(context.db,id,'import');return {id,kind:'import',phase:row.phase,completed:row.completed,total:row.metadata.manifest.partCount,...(includeLease?await importLeaseStatus(context.db,row):{}),
    contentHash:row.metadata.contentHash??null,...(row.phase==='complete' && row.metadata.schemaUnverified?{schemaUnverified:row.metadata.schemaUnverified}:{}),requiredConfiguration:row.phase==='complete'?row.metadata.manifest.requiredConfiguration:[],...(row.metadata.bridge?{bridged:row.metadata.bridge}:{}),...(row.metadata.skippedTables?{skippedTables:row.metadata.skippedTables}:{}),...(row.metadata.safetyChanges?{safetyChanges:row.metadata.safetyChanges}:{}),...(row.phase==='complete'&&row.metadata.heldStaff?{heldStaff:row.metadata.heldStaff}:{}),...(row.phase==='complete'&&row.metadata.removedStaff?{removedStaff:row.metadata.removedStaff}:{}),...(row.phase==='complete'&&row.metadata.leftOut?{leftOut:row.metadata.leftOut}:{}),...(row.phase==='complete'&&row.metadata.installationKeyInventoryUnknown?{installationKeyInventoryUnknown:true}:{}),...(row.phase==='complete'&&row.metadata.installationKeyReopen?{installationKeyReopen:row.metadata.installationKeyReopen}:{})};
}
export async function activeImport(context,actor='direct') {
  const id=(await state(context.db)).import_job;
  return id && (await job(context.db,id,'import')).actor===actor?importStatus(context,id):null;
}
export async function abortImport(context,id,options={}) {
  const row=await job(context.db,id,'import');insist(row.phase!=='complete','import_complete',409);
  if(row.phase==='aborted')return importStatus(context,id);
  return withImportLease(context,id,leased=>abortLeasedImport(leased,row),{abort:true,...options});
}
async function abortLeasedImport(context,row) {
  const id=row.id;
  await removeOwned(context,id);row.phase='aborted';
  await context.db.batch([...cleanCopyStatements(context.db,row),save(context.db,row),
    // The installation's restore triggers distinguish publication from cleanup
    // using OLD.applying when the job pointer clears. Abort never publishes.
    statement(context.db,'UPDATE rer_portability_state SET applying=0 WHERE id=1 AND import_job=?',id),
    statement(context.db,'UPDATE rer_portability_state SET import_job=NULL WHERE id=1 AND import_job=?',id)]);
  return importStatus(context,id);
}
// A restore's staging outlives a worker that died mid-restore (a crashed process or workerd) and refuses
// every later import as running. Only a caller that owns the destination, as the local CLI does under the
// checkout's operation lock, may call this: a hosted service can have a live import.
export async function abortAbandonedImport(context) {
  const id=(await state(context.db)).import_job;
  if(!id)return null;
  await abortImport(context,id,{soleOperator:true});return id;
}

// A ledger carried in parts cannot authorize a durable job at create time.
// Collect this legacy upload in the service instance, authenticate it in full,
// then enter the ordinary durable import path. A lost collector is re-uploaded;
// it owns no destination data, lock, staging table or job to recover.
export function libraryImports(context,direct,migrationRoot) {
  const pending=new Map();
  const status=row=>({id:row.id,kind:'import',phase:row.phase,completed:row.parts.length,total:row.manifest.partCount,contentHash:null,requiredConfiguration:[]});
  return {
    ...direct,
    async create(manifest,actor='direct',options={}) {
      if(manifest?.version!==2 || manifest.schemaObjects!==undefined || options.acknowledgeUnverifiedSchemaObjects || options.ledgers)return direct.create(manifest,actor,options);
      await checkManifest(manifest);
      if(!archivedLedgerTables(manifest).length)return direct.create(manifest,actor,options);
      insist(manifest.product===context.config.product,'wrong_product');
      await (context.migrationHistory?.()??readLedger(context.db));
      insist(!(await statement(context.db,'SELECT import_job FROM rer_portability_state WHERE id=1').first())?.import_job && ![...pending.values()].some(row=>row.phase==='staging'),'import_running',409);
      context.migrations??=await libraryMigrations(context.db,context.inputPolicy,migrationRoot);
      const id=crypto.randomUUID();pending.set(id,{id,manifest:structuredClone(manifest),actor,parts:[],phase:'staging',later:options.later});return id;
    },
    async uploadPart(id,index,part) {
      const row=pending.get(id);if(!row)return direct.uploadPart(id,index,part);
      insist(row.phase==='staging','import_phase',409);await checkPart(part,index,context.config.partBytes);
      if(row.parts[index]){insist(row.parts[index].sha256===part.sha256,'part_conflict',409);return status(row);}
      insist(index===row.parts.length && index<row.manifest.partCount,'part_order',409);
      row.parts.push(structuredClone(part));return status(row);
    },
    async finalize(id,options={}) {
      const row=pending.get(id);if(!row)return direct.finalize(id,options);
      const {manifest,parts}=row;insist(row.phase==='staging','import_phase',409);insist(parts.length===manifest.partCount,'parts_missing');
      const content=new ContentVerifier(manifest),archive=new ArchiveVerifier(manifest),reader=ledgerReader();reader.add(manifest);
      for(const part of parts){archive.add(part);reader.add(part);for(const item of part.items)content.add(item);}
      const digest=content.digest();
      if(options.contentHash!==undefined)insist(digest===options.contentHash,'content_checksum');
      insist(options.archiveHash===archive.digest(),'archive_checksum',409);
      const ledgers=reader.ledgers(),history=archivedHistory(manifest,ledgers);
      insist(history?.length && history.every(entry=>entry.sha256),'schema_mismatch:legacy_schema',409);
      const replay=await context.migrations(),files=replay.names.map(name=>({name,sha256:replay.sha256?.(name),aliases:replay.aliases?.(name)}));
      const recorded=matchMigrationLedger(history,files,replay);
      insist(canonicalJson(recorded)===canonicalJson(replay.names.slice(0,recorded.length)),'schema_mismatch:migration_history',409);
      const actual=await direct.create(manifest,row.actor,{ledgers,id,later:row.later});
      pending.delete(id);
      for(const part of parts)await direct.uploadPart(actual,part.index,part);
      return direct.finalize(actual,options);
    },
    async status(id){return pending.has(id)?status(pending.get(id)):direct.status(id);},
    async active(actor='direct'){const row=[...pending.values()].find(row=>row.actor===actor && row.phase==='staging');return row?status(row):direct.active(actor);},
    async abort(id){const row=pending.get(id);if(!row)return direct.abort(id);row.phase='aborted';row.parts=[];return status(row);},
    async lookup(id){return pending.has(id)?status(pending.get(id)):direct.lookup(id);},
    async actor(id){return pending.get(id)?.actor??direct.actor(id);},
  };
}
