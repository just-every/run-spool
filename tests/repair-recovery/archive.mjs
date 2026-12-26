import {beforeNativeSymbols} from '../fixtures/archive-before-native-symbols.mjs';
import {beforeRelayPrivacy,beforeTombstoneTables,rebuiltArchive} from '../fixtures/archive-before-relay-privacy.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {archiveProjection} from '../archive.mjs';
import {readArchive,makePart} from '../../src/modules/portability/index.mjs';
import {ContentVerifier,ArchiveVerifier} from '../../src/modules/portability/format.mjs';
import {canonicalJson,sha256} from '../../src/modules/portability/hash.mjs';
import {canonical} from '../../src/domain/privacy.ts';
// The declared pre-repair inventory also predates erasure receipts (0018),
// identity links (0020), operator custody (0031), execution (0032), and
// stable bundle grouping routes (0035) and inbound filter policies (0039).
const repairTables=['repair_checks','repairs','rer_erasure_operations','rer_dependency_installation','rer_dependency_link'];
const operatorTables=['grouping_proposals','grouping_corrections','event_grouping','issue_assignments','suppression_policies','event_suppressions','deployment_path_mappings','deployment_manifests'];
const executionTables=['reproducers','reproducer_runs','fix_workflows','fix_receipts','exposures'];
const deliveryTables=['alert_provider_events','alert_digest_settings','alert_snoozes','alert_suppressed','alert_scheduled_mail'];
// TEAM-004 short IDs and commit citations (0059) arrive after repairs too; restore numbers the older archive's issues afresh.
const citationTables=['spool_notification_preferences','short_id_prefixes','issue_short_ids','issue_short_id_moves','commits','release_commits','commit_links','repository_link_log','commit_sharing','sentry_releases','sentry_deploys'];
// TEAM-001 membership/notification custody, alert conditions, scrubbing rules and c16's artifact stores also postdate the pre-repair archive.
const laterCustodyTables=['spool_import_proposals','sentry_transactions','agent_door_retired_refs','bs_retired','alert_rule_configs','scrubbing_policies','scrubbing_changes','spool_organizations','spool_members','spool_project_teams','spool_project_grants','spool_member_invites','spool_service_accounts','spool_service_scopes','spool_team_digest_settings','spool_team_snoozes','spool_team_mail','suspect_decisions','slack_delivery_meta','project_identity_keys','health_sessions','health_aggregates','identity_policies','event_identities','retention_policies','review_stamps','review_views'];
const loaderTables=['loader_settings','artifact_storage_settings','source_map_builds','source_map_build_files'];
const lifecycleTables=['issue_recurrence_boundaries','issue_priorities','issue_activity','issue_comments','issue_subscriptions','recurrence_policies','issue_suppressions'];
const laterTables=[...lifecycleTables,...laterCustodyTables,...loaderTables,...deliveryTables,...citationTables,...repairTables,...operatorTables,...executionTables,'grouping_routes','inbound_filter_policies','feedback','grouping_policies','release_policies','release_metadata','release_builds','issue_resolutions','deployment_runs','deployment_steps','deployment_notices'];
// The archive an installation without repair history exports: the same rows in
// the inventory before migration 0016, with Base's own schema and content hashes.
export async function preRepairArchive(text){
 const records=[];for await(const record of readArchive(new Response(text).body))records.push(record);
 const [manifest]=records,data=Object.fromEntries(manifest.tables.map(table=>[table.name,[]]));
 for(const part of records.filter(record=>record.kind==='part'))for(const item of part.items)if(item.kind==='row')data[item.table].push(item);
 data.audit=data.audit.filter(item=>!item.row.kind.startsWith('repair_')).map((item,index)=>({...item,index}));
 await beforeNativeSymbols(manifest);
 const tables=manifest.tables.filter(table=>!laterTables.includes(table.name)).map(table=>({...table,count:data[table.name].length}));
 const items=tables.flatMap(table=>data[table.name]),parts=[];
 for(let offset=0;offset<items.length;offset+=500)parts.push(await makePart(parts.length,items.slice(offset,offset+500)));
 // Archives from before 0016 predate the recorded migration list as well.
 const {migrations:_recorded,...previous}=manifest;
 // Rebuilt from rows alone, it carries no safe-audit payload, as a previous format.
 const earlier={...previous,payloads:[],tables,partCount:parts.length,schema:await sha256(canonicalJson(tables.map(({name,sql})=>({name,sql}))))};
 const verifier=new ContentVerifier(earlier),binding=new ArchiveVerifier(earlier);for(const item of items)verifier.add(item);for(const part of parts)binding.add(part);
 return [earlier,...parts,{kind:'closing',partCount:parts.length,contentHash:verifier.digest(),archiveHash:binding.digest()}].map(record=>canonicalJson(record)+'\n').join('');
}
const withoutRepairs=data=>Object.fromEntries(Object.entries(data).filter(([table])=>![...lifecycleTables,...laterCustodyTables,...repairTables,...citationTables,...loaderTables,'grouping_policies','release_policies','release_metadata','release_builds','issue_resolutions','deployment_runs','deployment_steps','deployment_notices'].includes(table)).map(([table,rows])=>[table,(table==='audit'?rows.filter(row=>!row.kind.startsWith('repair_')):rows).map(canonical).sort()]));
// A release before relay privacy also predates feedback review. Keep its
// recorded migration prefix and table inventory consistent with that release.
async function beforeFeedbackReviewRelease(manifest){
 await beforeRelayPrivacy(manifest);
 // Keep the historical prefix even when later migrations are added or renumbered.
 const laterMigration=name=>Number.parseInt(name,10)>=109;
 if(manifest.migrations)manifest.migrations=manifest.migrations.filter(name=>!laterMigration(name));
 if(manifest.migrationLedger)manifest.migrationLedger={...manifest.migrationLedger,entries:manifest.migrationLedger.entries.filter(entry=>!laterMigration(entry.name)&&(!manifest.migrations||manifest.migrations.includes(entry.name)))};
 // These installation-only objects did not exist in the historical release.
 if(manifest.schemaObjects)manifest.schemaObjects=manifest.schemaObjects.filter(object=>!['spool_member_identity','capture_sources'].includes(object.name)&&object.table!=='capture_sources');
 const migration=await readFile(new URL('../../migrations/core/0040_feedback.sql',import.meta.url),'utf8');
 const sql=/CREATE TABLE feedback \([\s\S]*?\n\);/.exec(migration)[0].replace(/;$/,'');
 manifest.tables=manifest.tables.map(table=>table.name==='feedback'?{...table,sql,columns:table.columns.filter(column=>column.name!=='private_data')}:table);
}
// Part 4: a pre-repair archive restores with empty repair tables; a populated
// archive restores repairs, checks and every verdict input intact.
export async function archiveProof(app,{issue,repair,cutoff,credentials}){
 const originalCookie=app.cookie;
 const source=await app.archive();assert.ok(source.data.repairs.length&&source.data.repair_checks.length);
 const read=async()=>(await app.json(`/api/projects/a/repairs?issue=${issue}`)).repairs.find(row=>row.id===repair.id);
 const before=await read();
 await app.resetRestore(await preRepairArchive(source.text));
 let restored=await app.archive();assert.deepEqual(restored.data.repairs,[]);assert.deepEqual(restored.data.repair_checks,[]);
 for(const table of [...laterCustodyTables,...loaderTables,...deliveryTables,...operatorTables,...executionTables,'grouping_routes','inbound_filter_policies','feedback','grouping_policies','release_policies','release_metadata','release_builds','issue_resolutions','deployment_runs','deployment_steps','deployment_notices'])assert.deepEqual(restored.data[table],[],'pre-repair archive starts '+table+' empty');
 for(const table of lifecycleTables.filter(table=>table!=='issue_priorities'))assert.deepEqual(restored.data[table],[],'pre-repair archive has no collaborative history');
 assert.deepEqual(restored.data.issue_priorities.map(canonical).sort(),source.data.issue_priorities.map(canonical).sort(),'older native errors receive the same automatic priority');
 assert.deepEqual(withoutRepairs(restored.data),withoutRepairs(source.data),'pre-repair archive restores every other row');
 // A previous release's own archive (ledger through 0101, relay triggers as 0099 wrote them) restores whole; the
 // same inventory with one foreign trigger is refused by the public door and mutates nothing.
 const foreignObject={name:'foreign_inventory_trigger',type:'trigger',table:'issues',sql:'CREATE TRIGGER foreign_inventory_trigger AFTER INSERT ON issues BEGIN SELECT 1; END'};
 const previousRelease=await rebuiltArchive(source.text,beforeFeedbackReviewRelease),foreignInventory=await rebuiltArchive(source.text,async manifest=>{await beforeFeedbackReviewRelease(manifest);manifest.schemaObjects.push(foreignObject);});
 await app.resetRestore(previousRelease,foreignInventory);restored=await app.archive();
 for(const table of Object.keys(source.data))assert.deepEqual(restored.data[table].map(canonical).sort(),source.data[table].map(canonical).sort(),'previous-release archive restores '+table);
 // The previous release's current-format archive carries every table but the two erasure tombstone tables.
 await app.resetRestore(await rebuiltArchive(source.text,beforeTombstoneTables,{objectIdentity:true}));restored=await app.archive();
 for(const table of Object.keys(source.data))assert.deepEqual(restored.data[table].map(canonical).sort(),source.data[table].map(canonical).sort(),'previous-format archive restores '+table);
 await app.resetRestore(source.text);restored=await app.archive();
 for(const table of Object.keys(source.data))assert.deepEqual(restored.data[table].map(canonical).sort(),source.data[table].map(canonical).sort(),'restored '+table);
 // Restored deliveries are historical, so reconciliation cannot change the
 // snapshot while the public stopped-installation export starts.
 const cliCredentials={};for(const kind of ['agent','ingest','deploy'])cliCredentials[kind]=(await app.json('/api/projects/a/keys','POST',{kind})).key;
 assert.ok((await app.json(`/api/projects/a/issues/${issue}/packet`,'GET',undefined,{agent:cliCredentials.agent})).bounds.availableEvents>0,'the new source agent key is active before export');
 const cliCookie=app.cookie,cliSource=await app.archive();
 await app.stopDev();await mkdir(resolve(app.checkout.root,'exports'),{recursive:true});
 await app.checkout.command(['export','--output','exports/repair-private.jsonl']);
 const cli=await archiveProjection(new Response(await readFile(resolve(app.checkout.root,'exports/repair-private.jsonl'))));
 assert.deepEqual(cli.data,cliSource.data,'public rer export carries the same populated product, private maps, repairs and checks as HTTP');
 for(const credential of [...Object.values(cliCredentials),cliCookie.slice(cliCookie.indexOf('=')+1)])assert.equal(cli.text.includes(credential),false,'public rer export excludes active authority bytes');
 for(const table of ['credentials','sessions','oa_sessions','oa_operators'])assert.equal(Object.hasOwn(cli.data,table),false,'public rer export excludes authority tables');
 await app.restoreCliFile('exports/repair-private.jsonl');restored=await app.archive();
 for(const table of Object.keys(cli.data))assert.deepEqual(restored.data[table].map(canonical).sort(),cli.data[table].map(canonical).sort(),'public rer import preserves every row in '+table);

 const after=await read(),stable=row=>({...row,observation:{...row.observation,evidence:{...row.observation.evidence,window:{start:row.observation.evidence.window.start}}}});
 const {historical,...restoredHistory}=after;assert.equal(historical,true,'restore labels preserved repair evidence as historical');
 assert.deepEqual(stable(restoredHistory),stable(before),'restored repair, checks and computed historical verdict');
 const packet=await app.json(`/api/projects/a/issues/${issue}/packet`);assert.equal(packet.repairs.find(row=>row.id===repair.id).historical,true);
 const restoredClaim=packet.repairs.find(row=>row.id===repair.id);
 assert.deepEqual(restoredClaim.checks.map(row=>row.reportedBy),['person','person']);
 assert.deepEqual(restoredClaim.facts.reportedBy,{approved:'person',merged:'person',deployed:'person',exercised:'person'});
 assert.equal(packet.verification.state,'inconclusive');assert.match(packet.verification.reason,/Restored history has no current repair proof/);
 const denied=async(path,options)=>{const response=await app.request(path,'GET',undefined,options);assert.equal(response.status,401,'source authority is not restored');await response.body?.cancel();};
 for(const cookie of [originalCookie,cliCookie])await denied('/api/projects',{headers:{Cookie:cookie}});
 for(const key of [credentials.agent,cliCredentials.agent])await denied(`/api/projects/a/issues/${issue}/packet`,{agent:key});
 for(const kind of ['ingest','deploy'])for(const authority of [credentials,cliCredentials]){const response=await app.request(kind==='ingest'?'/api/ingest/a':'/api/projects/a/releases','POST',kind==='ingest'?{version:1,eventId:'synthetic-spool-restore'}:{name:'synthetic-spool-restore',build:'restore'},{agent:authority[kind]});assert.equal(response.status,401,'restored project grants cannot write');await response.body?.cancel();}
 const quiet=await app.archive();assert.deepEqual(quiet.data,restored.data,'source grant refusals change no restored product rows');
 assert.ok(restored.data.alert_rules.length>0,'restore includes a real previously enabled rule');assert.ok(restored.data.alert_rules.every(row=>row.enabled===0),'restored rules are disabled');
 // Retention keeps the repair and marks its snapshot events that are gone.
 await app.json('/api/projects/a/retention','POST',{cutoff,apply:true});
 const retained=await read(),retainedArchive=await app.archive();
 assert.deepEqual(retainedArchive.data.repairs,restored.data.repairs,'cutoff preserves every stored repair fact and snapshot');
 assert.deepEqual(retainedArchive.data.repair_checks,restored.data.repair_checks,'cutoff preserves every stored check');
 assert.equal(retained.id,repair.id);assert.deepEqual(retained.checks,before.checks);assert.deepEqual(retained.facts,before.facts);
 assert.deepEqual(retained.snapshot.events.map(row=>row.id),before.snapshot.events.map(row=>row.id),'snapshot identities and order survive cutoff');
 const expired=new Set(restored.data.events.filter(row=>row.project==='a'&&row.received<cutoff).map(row=>row.id));
 assert.ok(before.snapshot.events.some(row=>expired.has(row.id)),'cutoff actually expires snapshotted evidence');
 assert.deepEqual(retained.snapshot,{...before.snapshot,events:before.snapshot.events.map(row=>({...row,state:expired.has(row.id)?'removed_by_retention':row.state}))},'every expired snapshot has an explicit coverage gap');
 assert.ok(retained.observation.evidence.recurrence.events.length>0,'a retained recurrence still witnesses the failed repair');
 assert.ok(retained.observation.evidence.recurrence.events.every(row=>retainedArchive.data.events.some(event=>event.id===row.id&&event.received>=cutoff)),'the recurrence is backed by retained evidence after cutoff');
 assert.equal(retained.observation.verdict,'recurred');
 // The same public event ID can be admitted again beyond the dedup horizon.
 // Its new occurrence cannot fill a gap in a previously recorded snapshot.
 const removed=restored.data.events.find(row=>row.project==='a'&&expired.has(row.id)&&before.snapshot.events.some(event=>event.id===row.id));
 const ingest=await app.json('/api/projects/a/keys','POST',{kind:'ingest'});
 const retry=await app.json('/api/ingest/a','POST',JSON.parse(removed.payload),{agent:ingest.key});
 assert.equal(retry.outcome,'accepted');
 const reread=await app.json(`/api/projects/a/issues/${issue}/packet`);
 assert.notEqual(reread.events.find(event=>event.id===removed.id).occurrence,removed.occurrence);
 assert.deepEqual(reread.repairs.find(row=>row.id===repair.id).snapshot,retained.snapshot);
 return {restoredTables:Object.keys(source.data).length,repairs:source.data.repairs.length,checks:source.data.repair_checks.length,snapshot:retained.snapshot.events};
}
