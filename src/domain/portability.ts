import { beforeDelegation, delegationMigration } from './fixes/archive';
import { beforeReserve, returningReserveMigration, unseenReserveMigration } from './capture-reserve';
import { businessOpenMigrations, beforeBusinessOpenObjects } from './business-open-archive';
import { doorHoldMigrations, beforeDoorHolds } from './agent-door/archive-compat';
import { alertWorkMigrations,beforeAlertWorkObjects,boundedReadTables } from './alerts/archive-work-compat';
import { predatesStampIndex, previousStampGroupingObjects, stampGroupingMigration } from './grouping/stamp';
import { keyMetadataMigration, previousKeyMetadataObjects } from './key-metadata-compat';
import { qualificationTable } from './erasure/receiver-qualification.mjs';
import { restoreTranslatedProjection } from './alerts/archive-history';
import { ledgerReader } from '../modules/portability/ledgers.mjs';
import { nativeSymbolTables, nativeDebugFileTables } from './native-symbols/archive';
import { previousNativeSymbolObjects, previousRelayPrivacyObjects } from './native-symbols/compat';
import { notificationPreferenceTables, notificationPreferenceExportRow } from './notifications/archive';
import { keyRateTables } from './key-rate-limits/model';
import {ensureIssuePriorities} from './issue-priority/model';
import {ensureRecurrenceBoundaries} from './recurrence/model';
import {suppressionExportRow} from './suppression/archive';
import {discussionExportRow} from './discussion/archive';
import {lifecycleTables} from './lifecycle/archive';
import { reportingTables, reportingExportRow } from './dashboards/archive';
import { memberTables, teamAlertTables, memberExportRow } from './members/archive';
import {scrubbingTables} from './scrubbing/archive';
import {reviewTables} from './review/model';
import {retentionTables} from './retention-policy';
import {identityTables} from './identities/archive';
import {sessionTables} from './sessions/archive';
import { suspectTables } from './suspects/archive';
import { loaderTables } from './loader/archive';
import { proposalTables, proposalExportRow } from './proposals/archive';
import {followUpExcludedTables} from './follow-up/types';
import { safeAuditExcludedTables, auditPayload, SAFE_AUDIT_PAYLOAD } from './audit/archive';
import { deploymentTables,deploymentExportRow } from './deployments/archive';
import { releaseTables } from './releases/archive';
import { orderedReleaseExports } from './releases/archive-order';
import { groupingTables } from './grouping/archive';
import {inboundFilterTables} from './filters/archive';
import { feedbackTables, beforeFeedbackReview } from './feedback/archive';
import { bundleTables } from './bundle-grouping';
import { operatorTables } from './operators/archive';
import { installerGrantTables, projectAgentArtifacts } from './agent-door/artifact-map.mjs';
import { rosterArtifacts } from '../modules/business-settings/retire.ts';
import { createPortability, readArchive, makePart, canonicalJson, sha256, PortabilityError } from '../modules/portability/index.mjs';
import { catalogue, policy } from '../modules/portability/catalogue.mjs';
import { schemaIdentityOf } from '../modules/portability/schema-identity.mjs';
import { platformTable, restorableManifest } from '../modules/portability/bookkeeping.mjs';
import { ArchiveVerifier } from '../modules/portability/format.mjs';
import { alertArchiveTables, alertExcludedTables, alertExportRow, validateAlertArchive } from './alerts/archive';
import { validateArchive, validateArchiveRows, tables, tombstoneArchiveTables } from './archive';
import { repairArchiveTables, validateRepairArchive } from './repairs/archive';
import { emptyExecutionTables, executionArchiveTables, executionExcludedTables, validateExecutionArchive } from './execution-archive';
import { erasureArchiveTables, erasureExcludedTables, validateErasureArchive } from './erasure/archive';
import { fenceLegacyOccurrences } from './occurrences';
import { scrubExportRow } from './stored-text';
import { isPreviousSchema, readPreviousArchive, normalizePreviousArchive, retireArchiveSetupToken } from './archive-compat';
import { linkArchiveTables, linkMigrations, emptyLinkTables, sealedKeysMigration, dependencyInstallTable, oldDependencyColumns, beforeSealedKeys } from './link-archive';
import { shortIdTables } from './short-ids/archive';
import { commitTables } from './commits/archive';
import { sentryCliTables, sentryCliExcludedTables } from './sentry-cli/archive';
import { ensureShortIds } from './short-ids/assign';
import { archiveStream } from './archive-stream';
import type { ArchivePolicy, MigrationReplay } from '../modules/portability/index.mjs';

export { archiveStream };

export type MigrationProvider = (db: D1Database, policy: ArchivePolicy) => Promise<MigrationReplay>;

function stagedValidation(later: string[] = []) {
 return async ({ db, read, manifest }: { db: D1Database; read: (table: string) => Promise<any[]>; manifest: any }) => {
  const rows=Object.fromEntries(await Promise.all([...Object.keys(tables),...alertArchiveTables,...repairArchiveTables,...erasureArchiveTables,...executionArchiveTables].map(async table => [table, await read(table)])));
  let data;
  try {
   // Erasure validates and removes anonymised audit facts before validators
   // that require the original execution or repair records to still exist.
   const withoutErasedAudit=validateErasureArchive(rows);
   data=await validateArchiveRows(validateAlertArchive(validateRepairArchive(validateExecutionArchive(withoutErasedAudit))),false,rows.alert_rules);
  } catch (error) {
   // Preserve only these fixed product diagnostics as portability refusals.
   // Native/JSON errors may contain archive values and must not become codes.
   if (error instanceof PortabilityError) throw error;
   if (error instanceof Error && ['Archive erasure in progress','Archive erasure receipt','Archive erased audit','Invalid execution archive','Invalid repair archive','Invalid alert archive'].includes(error.message)) throw new PortabilityError(error.message);
   throw error;
  }
  await fenceLegacyOccurrences(db, manifest, data, later);
  return true;
 };
}

// Door and Business custody stay on the installation, except the two value-free erasure tombstone tables: an erased
// person's retired policy references and roster digests travel, so a restore never makes them eligible again.
const tombstoneTables=Object.keys(tombstoneArchiveTables);
const custodyExcluded=[...new Set([...projectAgentArtifacts.artifacts.map(item=>item.table),...rosterArtifacts.map(item=>item.table),...installerGrantTables,qualificationTable])].filter(table=>!tombstoneTables.includes(table));
export const portabilityPolicy = {
 product: 'runeditrun/errors-workbench', excludeTables: ['capture_sources','dry_runs',...keyRateTables,...custodyExcluded,'spool_standing_requests','spool_agent_operations','spool_agent_custody','spool_native_approvals','spool_erasure_agents','spool_native_audit_actors','restored_work','scrubbing_previews','spool_follow_up_alternates','spool_service_credentials','spool_local_owner_passkeys','spool_local_invite_links','spool_pending_roster_members','spool_pending_roster_scopes','spool_roster_sign_in_links','retention_runs','credentials', 'sessions', 'login_budget', 'browser_origin_guards','spool_authority_guards','operator_guards',...safeAuditExcludedTables,...followUpExcludedTables,'deployment_actors','release_order_keys','checkin_routes','checkin_links','ik_%', ...alertExcludedTables, ...erasureExcludedTables, ...executionExcludedTables, ...sentryCliExcludedTables, ...boundedReadTables],
 exportRow: (table: string, row: any) => scrubExportRow(table, notificationPreferenceExportRow(table, reportingExportRow(table, suppressionExportRow(table, discussionExportRow(table, memberExportRow(table, proposalExportRow(table, deploymentExportRow(table, alertExportRow(table, row))))))))),
 requiredConfiguration: ['OWNER_EMAIL', 'SESSION_SECRET', 'AUTH_ORIGIN', 'AUTH_LOCAL', 'MAIL_PROVIDER', 'MAIL_FROM', 'ALERT_DESTINATIONS', 'ALERT_DESTINATION_HASH_KEY', 'ALERT_PUBLIC_ORIGIN', 'INTEGRATION_EGRESS'],
 validateStaged: stagedValidation(),
};
// Current archives carry the safe audit chronology as a payload. Previous
// formats have none; restoring one uses the payload-free policy, and the
// restore commit gives its journal rows legacy facts instead.
export async function portability(db: D1Database, safeAudit = true, migrationProvider?: MigrationProvider) {
 const policy = safeAudit ? { ...portabilityPolicy, extraPayloads: { [SAFE_AUDIT_PAYLOAD]: auditPayload(db) } } : portabilityPolicy;
 const migrations = migrationProvider ? () => migrationProvider(db, policy) : undefined;
 const service = await createPortability({ db, policy, migrations });
 const exports=orderedReleaseExports(service.exports);
 return { ...service, db, migrationProvider, inputPolicy:policy, exports, status:async(id:string)=>{
  const status=await service.status(id);return status.kind==='export'?exports.status(id):status;
 }, imports: { ...service.imports,
  async finalize(id: string, options?: any) {
   // Include an explicitly supplied later journal in the legacy-key fence too.
   // Base still validates that journal and enforces its normal epoch/key fence.
   const checked = options?.laterJournal ? await createPortability({ db, policy: { ...policy, validateStaged: stagedValidation(options.laterJournal.journal) }, migrations }) : service;
   return checked.imports.finalize(id, options);
  },
 } };
}
// Archives from before later additive tables (the identity link's two in
// 0020, erasure receipts in 0018, and before that the two repair tables in 0016) carry exactly today's inventory
// minus those tables. Their verified rows restore unchanged into today's
// schema; the later tables start empty.
// Each set names the additive migrations that created it; an archive that
// records its applied migrations gains exactly those, nothing else.
const operatorNames=Object.keys(operatorTables);
const operatorMigration='0031_operator_corrections.sql';
const executionMigration='0032_execution.sql';
// 0033 adds only the excluded fix_leases table: an archive with today's tables
// that records migrations without it gains just that name.
const leaseMigration='0033_fix_leases.sql';
const mappingTables = ['deployment_path_mappings'];
const mappingMigration = '0034_source_paths.sql';
const bundleNames=Object.keys(bundleTables),bundleMigration='0035_bundle_grouping.sql';
const laterTables = [
 { tables: mappingTables, migrations: [leaseMigration,mappingMigration] },
 { tables: [...executionArchiveTables,...mappingTables], migrations: [executionMigration, leaseMigration,mappingMigration] },
 ...[
  {tables:operatorNames,migrations:[operatorMigration]},
  { tables: [...operatorNames,...linkArchiveTables], migrations: [operatorMigration,...linkMigrations] },
  { tables: [...operatorNames,...erasureArchiveTables, ...linkArchiveTables], migrations: [operatorMigration,'0018_erasure.sql', ...linkMigrations] },
  { tables: [...operatorNames,...erasureArchiveTables, ...repairArchiveTables, ...linkArchiveTables], migrations: [operatorMigration,'0016_repairs.sql', '0018_erasure.sql', ...linkMigrations] },
 ].map(later => ({ tables: [...later.tables, ...executionArchiveTables,...mappingTables], migrations: [...later.migrations, executionMigration, leaseMigration,mappingMigration] })),
].map(later=>({tables:[...later.tables,...bundleNames],migrations:[...later.migrations,bundleMigration]}));
laterTables.unshift({tables:bundleNames,migrations:[bundleMigration]});
// Page-managed recipients are private configuration, not archive content.
for(const later of laterTables)later.migrations.push('0037_alert_destinations.sql');
laterTables.unshift({tables:[],migrations:['0037_alert_destinations.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(inboundFilterTables));later.migrations.push('0038_investigation_indexes.sql','0039_inbound_filters.sql')}
laterTables.unshift({tables:Object.keys(inboundFilterTables),migrations:['0038_investigation_indexes.sql','0039_inbound_filters.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(feedbackTables));later.migrations.push('0040_feedback.sql')}
laterTables.unshift({tables:Object.keys(feedbackTables),migrations:['0040_feedback.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(groupingTables));later.migrations.push('0041_business_import_door.sql','0042_grouping_rules.sql')}
laterTables.unshift({tables:Object.keys(groupingTables),migrations:['0041_business_import_door.sql','0042_grouping_rules.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(releaseTables));later.migrations.push('0043_sentry_releases.sql')}
laterTables.unshift({tables:Object.keys(releaseTables),migrations:['0043_sentry_releases.sql']});
// 0044-0048 add only import-kit and door tables, which archives exclude.
const importDoorMigrations=['0044_import_preparation_steps.sql','0045_import_custody_replace.sql','0046_import_erasure_progress.sql','0047_import_door_apply_failures.sql','0048_import_door_scopes.sql'];
for(const later of laterTables)later.migrations.push(...importDoorMigrations);
laterTables.unshift({tables:[],migrations:importDoorMigrations});
for(const later of laterTables){later.tables.push(...Object.keys(deploymentTables));later.migrations.push('0049_deployment_history.sql','0050_release_order_keys.sql')}
laterTables.unshift({tables:Object.keys(deploymentTables),migrations:['0049_deployment_history.sql','0050_release_order_keys.sql']});
for(const later of laterTables)later.migrations.push('0051_safe_audit.sql');
laterTables.unshift({tables:[],migrations:['0051_safe_audit.sql']});
// Derived release ordering is rebuilt after restore and excluded from archives.
for(const later of laterTables)later.migrations.push('0052_release_order_cache.sql');
laterTables.unshift({tables:[],migrations:['0052_release_order_cache.sql']});
// 0053 adds only excluded audit context, staging and legacy-action tables.
for(const later of laterTables)later.migrations.push('0053_audit_transactions.sql');
laterTables.unshift({tables:[],migrations:['0053_audit_transactions.sql']});
for(const later of laterTables)later.migrations.push('0054_release_resolution_dist.sql');
laterTables.unshift({tables:[],migrations:['0054_release_resolution_dist.sql']});
for(const later of laterTables)later.migrations.push('0055_follow_up.sql');
laterTables.unshift({tables:[],migrations:['0055_follow_up.sql']});
// 0056 adds only the door's archive tables, which archives exclude (ik_%).
for(const later of laterTables)later.migrations.push('0056_import_door_archives.sql');
laterTables.unshift({tables:[],migrations:['0056_import_door_archives.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(proposalTables));later.migrations.push('0057_grouping_proposals.sql')}
laterTables.unshift({tables:Object.keys(proposalTables),migrations:['0057_grouping_proposals.sql']});
const deliveryTables=['alert_provider_events','alert_digest_settings','alert_snoozes','alert_suppressed','alert_scheduled_mail'];
for(const later of laterTables){later.tables.push(...deliveryTables);later.migrations.push('0058_alert_delivery.sql')}
laterTables.unshift({tables:deliveryTables,migrations:['0058_alert_delivery.sql']});
const citationTables=[...Object.keys(shortIdTables),...Object.keys(commitTables)];
for(const later of laterTables){later.tables.push(...citationTables);later.migrations.push('0059_short_ids_commit_citations.sql')}
laterTables.unshift({tables:citationTables,migrations:['0059_short_ids_commit_citations.sql']});
const cliTables=Object.keys(sentryCliTables);
for(const later of laterTables){later.tables.push(...cliTables);later.migrations.push('0060_sentry_cli.sql')}
laterTables.unshift({tables:cliTables,migrations:['0060_sentry_cli.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(loaderTables));later.migrations.push('0061_loader_settings.sql')}
laterTables.unshift({tables:Object.keys(loaderTables),migrations:['0061_loader_settings.sql']});
for(const later of laterTables){later.tables.push('artifact_storage_settings');later.migrations.push('0067_artifact_storage.sql')}
laterTables.unshift({tables:['artifact_storage_settings'],migrations:['0067_artifact_storage.sql']});
for(const later of laterTables){later.tables.push('source_map_builds','source_map_build_files');later.migrations.push('0068_artifact_build_sets.sql')}
laterTables.unshift({tables:['source_map_builds','source_map_build_files'],migrations:['0068_artifact_build_sets.sql']});
// 0069 adds only check-in connections and links; both are excluded, so an archive never carries a heartbeat capability URL.
for(const later of laterTables)later.migrations.push('0069_checkin_routes.sql');
laterTables.unshift({tables:[],migrations:['0069_checkin_routes.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(suspectTables));later.migrations.push('0070_suspect_decisions.sql')}
laterTables.unshift({tables:Object.keys(suspectTables),migrations:['0070_suspect_decisions.sql']});
for(const later of laterTables){later.tables.push('slack_delivery_meta');later.migrations.push('0071_slack_destinations.sql')}
laterTables.unshift({tables:['slack_delivery_meta'],migrations:['0071_slack_destinations.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(sessionTables));later.migrations.push('0072_release_sessions.sql')}
laterTables.unshift({tables:Object.keys(sessionTables),migrations:['0072_release_sessions.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(identityTables));later.migrations.push('0073_identity_policy.sql')}
laterTables.unshift({tables:Object.keys(identityTables),migrations:['0073_identity_policy.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(retentionTables));later.migrations.push('0074_retention_policy.sql')}
laterTables.unshift({tables:Object.keys(retentionTables),migrations:['0074_retention_policy.sql']});
for(const later of laterTables)later.migrations.push('0075_retention_schedule.sql');
laterTables.unshift({tables:[],migrations:['0075_retention_schedule.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(reviewTables));later.migrations.push('0076_review_inbox.sql')}
laterTables.unshift({tables:Object.keys(reviewTables),migrations:['0076_review_inbox.sql']});
const membershipTables=Object.keys(memberTables);
for(const later of laterTables){later.tables.push(...membershipTables);later.migrations.push('0077_members.sql')}
laterTables.unshift({tables:membershipTables,migrations:['0077_members.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(teamAlertTables));later.migrations.push('0078_team_alerts.sql','0079_team_mail_scope.sql')}
laterTables.unshift({tables:Object.keys(teamAlertTables),migrations:['0078_team_alerts.sql','0079_team_mail_scope.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(lifecycleTables));later.migrations.push('0083_collaborative_lifecycle.sql')}
laterTables.unshift({tables:Object.keys(lifecycleTables),migrations:['0083_collaborative_lifecycle.sql']});
const reportingNames=Object.keys(reportingTables);
for(const later of laterTables){later.tables.push(...reportingNames);later.migrations.push('0081_reporting.sql')}
// Later additions extend each compatibility set. Keep the complete reporting
// collection independent so its carried-collection check stays authoritative.
laterTables.unshift({tables:[...reportingNames],migrations:['0081_reporting.sql']});
// Destination custody is excluded, so earlier archives need no added product rows.
for(const later of laterTables)later.migrations.push('0084_restored_work.sql');
laterTables.unshift({tables:[],migrations:['0084_restored_work.sql']});
for(const later of laterTables)later.migrations.push('0085_follow_up_acknowledgment.sql');
laterTables.unshift({tables:[],migrations:['0085_follow_up_acknowledgment.sql']});
const preferenceNames=Object.keys(notificationPreferenceTables);
for(const later of laterTables){later.tables.push(...preferenceNames);later.migrations.push('0086_notification_preferences.sql')}
laterTables.unshift({tables:[...preferenceNames],migrations:['0086_notification_preferences.sql']});
for(const later of laterTables){later.tables.push('alert_rule_configs');later.migrations.push('0087_alert_conditions.sql')}
laterTables.unshift({tables:['alert_rule_configs'],migrations:['0087_alert_conditions.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(scrubbingTables));later.migrations.push('0088_scrubbing_rules.sql')}
laterTables.unshift({tables:Object.keys(scrubbingTables),migrations:['0088_scrubbing_rules.sql']});
// Key quota state is bound to excluded credentials; restored projects need fresh keys.
for(const later of laterTables)later.migrations.push('0089_key_rate_limits.sql');
laterTables.unshift({tables:[],migrations:['0089_key_rate_limits.sql']});
const agentMigrations=['0099_agent_custody_replay_relay.sql','0098_agent_door.sql','0090_business_settings.sql','0097_business_people.sql','0091_native_agent_attribution.sql','0092_agent_runner_custody.sql','0093_native_agent_repository_consent.sql','0094_repository_proof_reference.sql','0095_agent_erasure_custody.sql','0096_native_action_actor_links.sql'];
for(const later of laterTables)later.migrations.push(...agentMigrations);
laterTables.unshift({tables:[],migrations:agentMigrations});
for(const later of laterTables){later.tables.push(...Object.keys(nativeSymbolTables));later.migrations.push('0100_native_symbols.sql')}
laterTables.unshift({tables:Object.keys(nativeSymbolTables),migrations:['0100_native_symbols.sql']});
for(const later of laterTables){later.tables.push(...Object.keys(nativeDebugFileTables));later.migrations.push('0101_native_debug_files.sql')}
laterTables.unshift({tables:Object.keys(nativeDebugFileTables),migrations:['0101_native_debug_files.sql']});
// 0102 and 0104 add the two erasure tombstone tables, which archives carry; 0103 only rewrites two relay triggers whose
// definitions stay in the object inventory (previousRelayPrivacyObjects maps them back for an archive without 0103).
const tombstoneMigrations=['0102_agent_retired_refs.sql','0103_agent_door_relay_privacy.sql','0104_business_retired.sql'];
for(const later of laterTables){later.tables.push(...tombstoneTables);later.migrations.push(...tombstoneMigrations)}
laterTables.unshift({tables:[...tombstoneTables],migrations:tombstoneMigrations});
// Match the exact archive inventory from before native attribution was added.
// Current archives retain and validate their declared attribution columns.
function beforeAgentAttribution(table:any,manifest:any){
 if(manifest.migrations?.includes('0091_native_agent_attribution.sql'))return table;
 const field=table.name==='repairs'?'recorded_by':table.name==='grouping_proposals'?'prepared_by':null;
 if(!field)return table;
 // Unrecorded native inventories can already carry attribution. Keep the
 // current descriptor only when the archive actually declares the column;
 // the exact descriptor comparison below still rejects forged additions.
 if(manifest.schemaObjects!==undefined && manifest.tables?.find((entry:any)=>entry.name===table.name)?.columns?.some((column:any)=>column.name===field))return table;
 const declaration=field==='recorded_by'?", recorded_by TEXT NOT NULL DEFAULT 'owner'":', prepared_by TEXT';
 return {...table,sql:table.sql.replace(declaration,''),columns:table.columns.filter((column:any)=>column.name!==field)};
}
for(const later of laterTables)later.migrations.push('0105_local_invitation_links.sql');
laterTables.unshift({tables:[],migrations:['0105_local_invitation_links.sql']});
// Project metrics rebuild only the feed's issue nullability; old archives retain
// the exact earlier declaration and column descriptor until translation.
const projectMetricMigrations=['0106_project_metric_alerts.sql','0107_sentry_transactions.sql','0108_alert_notify_targets.sql'];
for(const later of laterTables){later.tables.push('sentry_transactions');later.migrations.push(...projectMetricMigrations)}
laterTables.unshift({tables:['sentry_transactions'],migrations:projectMetricMigrations});
for(const later of laterTables)later.migrations.push('0109_feedback_review.sql');
laterTables.unshift({tables:[],migrations:['0109_feedback_review.sql']});
const rosterProposalMigration = '0110_sentry_roster_proposals.sql';
const memberIdentityMigration = '0112_member_identity.sql';
const captureSourcesMigration = '0113_capture_sources.sql';
const alertProposalMigration = '0114_sentry_alert_proposals.sql';
const afterRosterMigrations = [keyMetadataMigration, memberIdentityMigration, captureSourcesMigration, alertProposalMigration, stampGroupingMigration];
const rosterMigrations = [rosterProposalMigration, ...afterRosterMigrations];
// These upgrades preserve earlier review records and add no archived table after the roster.
for (const later of laterTables) {
 if (!later.tables.includes('spool_import_proposals')) later.tables.push('spool_import_proposals');
 later.migrations.push(...rosterMigrations);
}
laterTables.unshift(
 {tables: [], migrations: [stampGroupingMigration]},
 {tables: [], migrations: [alertProposalMigration, stampGroupingMigration]},
 {tables: [], migrations: afterRosterMigrations},
 {tables: ['spool_import_proposals'], migrations: rosterMigrations},
);
for(const later of laterTables)later.migrations.push(...alertWorkMigrations);
laterTables.unshift(...alertWorkMigrations.map((_,index)=>({tables:[],migrations:alertWorkMigrations.slice(index)})));
// 0122 changes only the linked installation's key metadata.
for(const later of laterTables)later.migrations.push(sealedKeysMigration);
laterTables.unshift({tables:[],migrations:[sealedKeysMigration]});
const ownerMailboxMigration = '0125_owner_mailboxes.sql';
for(const later of laterTables)later.migrations.push(ownerMailboxMigration);
laterTables.unshift({tables:[],migrations:[ownerMailboxMigration]});
const importLineageMigration = '0127_import_lineage_records.sql';
const importLineageObjects = new Set(['ik_door_live_record_order','ik_door_live_record_plan','ik_door_withdraw_records','events_live_project_received']);
for(const later of laterTables)later.migrations.push(importLineageMigration);
laterTables.unshift({tables:[],migrations:[importLineageMigration]});

const sealMigration='0128_import_record_verification.sql';
for(const later of laterTables)later.migrations.push(sealMigration);
laterTables.unshift({tables:[],migrations:[sealMigration]});
const sealObjects=new Set(['ik_seal_target_records','ik_seal_chain_revision','ik_seal_chain_scope','ik_seal_chain_delete','ik_seal_heads','ik_seal_plan_update',
 ...['ik_door_plan_chunks','ik_door_records','live'].flatMap(table=>['insert','delete','update'].map(op=>'ik_seal_'+table+'_'+op))]);

const installerGrantMigration='0129_installer_triage_grants.sql';
for(const later of laterTables)later.migrations.push(installerGrantMigration);
laterTables.unshift({tables:[],migrations:[installerGrantMigration]});
const effectHeadMigration='0130_agent_door_effect_head.sql';
for(const later of laterTables)later.migrations.push(effectHeadMigration);
laterTables.unshift({tables:[],migrations:[effectHeadMigration]});
const qualificationMigration='0131_agent_door_receiver_qualification.sql';
for(const later of laterTables)later.migrations.push(qualificationMigration);
laterTables.unshift({tables:[],migrations:[qualificationMigration]});
// 0136 adds only the excluded dry_runs table.
const dryRunMigration = '0136_dry_runs.sql';
for (const migration of [...businessOpenMigrations,delegationMigration,unseenReserveMigration,dryRunMigration,returningReserveMigration,...doorHoldMigrations]) {
 for (const later of laterTables) later.migrations.push(migration);
 laterTables.unshift({tables:[],migrations:[migration]});
}
const sameTableMigrations=[...alertWorkMigrations,sealedKeysMigration,ownerMailboxMigration,importLineageMigration,sealMigration,installerGrantMigration,effectHeadMigration,qualificationMigration,...businessOpenMigrations,delegationMigration,unseenReserveMigration,dryRunMigration,returningReserveMigration,...doorHoldMigrations];
// Grant rows stay local. Previous archives also lack the behaviors added to the shared tables.
const installerGrantObjects=new Set(['spool_installer_native_ended','spool_installer_agent_ended','spool_installer_archive_authority_guard']);
function beforeInstallerGrantObjects(objects:any[],manifest:any) {
 const isInstallerGrant=(object:any)=>installerGrantTables.includes(object.table) || installerGrantObjects.has(object.name);
 const present=Array.isArray(manifest.migrations)?manifest.migrations.includes(installerGrantMigration):manifest.schemaObjects?.some(isInstallerGrant);
 return present?objects:objects.filter(object=>!isInstallerGrant(object));
}

// Qualification rows are installation-private. Its index and triggers first
// appeared with 0131, and are part of the archive's complete schema identity.
function beforeReceiverQualificationObjects(objects:any[],manifest:any) {
 const belongs=(object:any)=>object.table===qualificationTable;
 const present=Array.isArray(manifest.migrations)?manifest.migrations.includes(qualificationMigration):manifest.schemaObjects?.some(belongs);
 return present?objects:objects.filter(object=>!belongs(object));
}

// These indexes and the custody trigger are part of the exact archive identity.
function beforeImportLineageObjects(objects:any[],manifest:any) {
 const isLineage=(object:any)=>importLineageObjects.has(object.name);
 const present=Array.isArray(manifest.migrations)?manifest.migrations.includes(importLineageMigration):manifest.schemaObjects?.some(isLineage);
 const hasSeals=Array.isArray(manifest.migrations)?manifest.migrations.includes(sealMigration):manifest.schemaObjects?.some((o:any)=>sealObjects.has(o.name));
 return objects.filter(object=>(present||!isLineage(object)) && (hasSeals||!sealObjects.has(object.name)));
}
// The private mailbox table is excluded from archives. Its behavior is still
// part of the schema inventory for archives written after the migration.
function beforeOwnerMailboxObjects(objects:any[],manifest:any) {
 const isMailbox = (object:any) => object.name==='oa_mail_proof_owner' || object.name==='oa_owner_mailbox_address_changed';
 const present = Array.isArray(manifest.migrations) ? manifest.migrations.includes(ownerMailboxMigration) :
  manifest.schemaObjects?.some(isMailbox);
 return present ? objects : objects.filter(object=>!isMailbox(object));
}
// The identity trigger is installation behavior, not an archived owner row.
// Older releases lack it; a no-ledger archive may carry either known inventory.
// Compare the entire selected inventory below so foreign or modified objects
// still refuse instead of being installed as new behavior.
function previousMemberIdentityObjects(objects:any[],manifest:any){
 const present=Array.isArray(manifest.migrations)?manifest.migrations.includes(memberIdentityMigration):
  Array.isArray(manifest.schemaObjects)&&manifest.schemaObjects.some((object:any)=>object.name==='spool_member_identity');
 return present?objects:objects.filter(object=>object.name!=='spool_member_identity');
}
function beforeProjectMetricObjects(objects:any[],manifest:any){
 const added=[['0106_project_metric_alerts.sql',['alert_metric_states','alert_metric_events']],['0107_sentry_transactions.sql',['sentry_transactions']],['0108_alert_notify_targets.sql',['alert_target_destinations','alert_intent_recipients']]] as const;
 const missing:string[]=added.filter(([migration])=>!manifest.migrations?.includes(migration)).flatMap(([,tables])=>[...tables]);
 return objects.filter(object=>!missing.includes(object.table));
}
function beforeProjectMetrics(table:any,manifest:any){
 if(table.name!=='alerts'||manifest.migrations?.includes('0106_project_metric_alerts.sql'))return table;
 return {...table,sql:table.sql.replace('issue TEXT REFERENCES issues(id)','issue TEXT NOT NULL REFERENCES issues(id)').replace(", CHECK((kind='metric' AND issue IS NULL) OR (kind<>'metric' AND issue IS NOT NULL))",''),columns:table.columns.map((column:any)=>column.name==='issue'?{...column,notnull:1}:column)};
}
function beforeSentryRosterTable(table:any,manifest:any){
 if(table.name==='spool_import_proposals' && !manifest.migrations?.includes(alertProposalMigration)
  && (Array.isArray(manifest.migrations) || !manifest.tables?.find((entry:any)=>entry.name===table.name)?.sql.includes(",'alert'"))) {
  return {...table,sql:table.sql.replace('CREATE TABLE "spool_import_proposals"','CREATE TABLE spool_import_proposals').replace(",'alert'",'')};
 }
 if(table.name!=='sentry_import_targets'||manifest.tables?.some((t:any)=>t.name==='spool_import_proposals'))return table;
 return {...table,sql:table.sql.replace(",'import-proposal'",'').replace('CREATE TABLE "sentry_import_targets"','CREATE TABLE sentry_import_targets')};
}
function beforeSentryRosterObjects(objects:any[],manifest:any){
 return manifest.tables?.some((t:any)=>t.name==='spool_import_proposals')?objects:objects.filter(o=>o.table!=='spool_import_proposals');
}
async function earlierManifest(db: D1Database, manifest: any) {
 const current = await catalogue(db, policy(portabilityPolicy));
 if (manifest?.kind !== 'manifest') return null;
 const product = await restorableManifest(manifest,{canonical:true});
 if(product.schemaObjects!==undefined && product.schema===current.identity)return null;
 // Base canonicalizes the product identity, including behavior objects.
 // Compare the known native table shape separately, then check the complete
 // behavior inventory before translating a format that declares it.
 const nativeTableIdentity=await sha256(canonicalJson(product.tables.map(({name,sql}:any)=>({name,sql}))));
 // Reporting definitions can accompany an earlier core inventory. Retain only
 // the complete collection; its schema and column descriptors still match exactly.
 const carriedReporting=Array.isArray(product.tables)&&reportingNames.every(name=>product.tables.some((table:any)=>table.name===name));
 // Every set that adds no archived table matches the same schema; an archive that records its migrations takes the
 // one holding every such migration it lacks (0.5.1 archives lack 0054, 0055 and 0056), never only the newest.
 const carriedRoster=product.tables.some((table:any)=>table.name==='spool_import_proposals');
 const compatibleSets=carriedRoster?laterTables.map(later=>({tables:later.tables.filter(name=>name!=='spool_import_proposals'),migrations:later.migrations.filter(name=>name!==rosterProposalMigration)})).filter(later=>later.migrations.length):laterTables;
 const sourceTables=current.tables.map((table:any)=>beforeSealedKeys(table,product));
 const earlierDependency=product.tables.find((table:any)=>table.name===dependencyInstallTable)?.columns.every((column:any)=>column.name!=='keys_sealed');
 const previousStampInventory=predatesStampIndex(product);
 const previousAlertInventory=Array.isArray(product.schemaObjects) &&
  beforeAlertWorkObjects(current.schemaObjects,product).length!==current.schemaObjects.length;
 const previousMailboxInventory=Array.isArray(product.schemaObjects) &&
  beforeOwnerMailboxObjects(current.schemaObjects,product).length!==current.schemaObjects.length;
 const previousLineageInventory=Array.isArray(product.schemaObjects) &&
  beforeImportLineageObjects(current.schemaObjects,product).length!==current.schemaObjects.length;
 const previousInstallerGrantInventory=Array.isArray(product.schemaObjects) &&
  beforeInstallerGrantObjects(current.schemaObjects,product).length!==current.schemaObjects.length;
 const previousQualificationInventory=Array.isArray(product.schemaObjects) &&
  beforeReceiverQualificationObjects(current.schemaObjects,product).length!==current.schemaObjects.length;
 const previousReserveInventory=Array.isArray(product.schemaObjects) && beforeReserve(current.schemaObjects,product)!==current.schemaObjects;
 const previousHoldInventory=Array.isArray(product.schemaObjects) && beforeDoorHolds(current.schemaObjects,product)!==current.schemaObjects;
 const previousFixInventory=Array.isArray(product.schemaObjects) && beforeDelegation(current.schemaObjects,product).length!==current.schemaObjects.length;
 const previousOpenInventory=Array.isArray(product.schemaObjects) &&
  beforeBusinessOpenObjects(current.schemaObjects,product).length!==current.schemaObjects.length;
 const tableless = [...new Set(compatibleSets.filter(later => !later.tables.length).flatMap(later => later.migrations))];
 for (const later of compatibleSets) {
  // A set that adds no archived table matches today's schema, so it applies only to an archive missing its migrations.
  const reviewOnly=later.tables.length===0 && later.migrations.includes('0109_feedback_review.sql')
    && later.migrations.every(name => ['0109_feedback_review.sql',...afterRosterMigrations,...sameTableMigrations].includes(name));
  const recordedUpgrade = Array.isArray(manifest.migrations) && later.migrations.some(name => !manifest.migrations.includes(name))
    && tableless.every(name => manifest.migrations.includes(name) || later.migrations.includes(name));
  const stampIndexOnly = previousStampInventory && !later.tables.length && later.migrations[0] === stampGroupingMigration;
  const sameTables=later.migrations.every(name=>sameTableMigrations.includes(name));
  if (!later.tables.length && !recordedUpgrade && !(!manifest.migrations?.length && (reviewOnly || stampIndexOnly || sameTables && (previousAlertInventory || earlierDependency || previousMailboxInventory || previousLineageInventory || previousInstallerGrantInventory || previousQualificationInventory || previousOpenInventory || previousFixInventory || previousReserveInventory || previousHoldInventory)))) continue;
  const missing=later.tables.filter(name=>!carriedReporting||!reportingNames.includes(name));
  if(later.tables.length&&!missing.length)continue;
  // An archive that records no migration list is either older than 0054 (issue_resolutions in its first form) or a current
  // format that carries none: try the recorded reading first, then today's form of that table.
  const earlierWith = (before0054: boolean) => reviewOnly || sameTables ? sourceTables.map((table:any)=>beforeSentryRosterTable(beforeFeedbackReview(table,manifest),manifest)) : sourceTables.filter((table: any) => !missing.includes(table.name)).map((table:any)=>beforeSentryRosterTable(beforeFeedbackReview(beforeProjectMetrics(beforeAgentAttribution(table,manifest),manifest),manifest),manifest)).map((table:any)=>table.name==='issue_resolutions'&&before0054?{...table,sql:table.sql.replace('CREATE TABLE \"issue_resolutions\"','CREATE TABLE issue_resolutions').replace("('plain','current','next','named')","('plain','current')")}:table);
  let earlier: any[] | undefined;
  for (const before0054 of new Set([!manifest.migrations?.includes('0054_release_resolution_dist.sql'), false])) {
   const candidate = earlierWith(before0054);
   if (nativeTableIdentity === await sha256(canonicalJson(candidate.map(({ name, sql }: any) => ({ name, sql }))))) { earlier = candidate; break; }
  }
  if (!earlier) continue;
  if (!Array.isArray(product.tables) || canonicalJson(product.tables.map(({ count, ...table }: any) => table)) !== canonicalJson(earlier)) throw new PortabilityError('legacy_column_inventory');
  // A recognized native table upgrade must retain a complete, known object
  // inventory. An unrecorded index/trigger is never installed or acknowledged.
  // Archives without an object inventory still require Base's legacy replay.
  const previousObjects = reviewOnly || sameTables ? current.schemaObjects : beforeSentryRosterObjects(beforeProjectMetricObjects(previousRelayPrivacyObjects(previousNativeSymbolObjects(current.schemaObjects,manifest),manifest),manifest),manifest);
  const installerObjects=beforeInstallerGrantObjects(beforeImportLineageObjects(beforeOwnerMailboxObjects(beforeAlertWorkObjects(previousStampGroupingObjects(previousKeyMetadataObjects(
   previousMemberIdentityObjects(previousObjects,manifest),manifest),manifest),manifest),manifest),manifest),manifest);
  const earlierObjects=beforeDoorHolds(beforeReserve(beforeDelegation(beforeBusinessOpenObjects(beforeReceiverQualificationObjects(installerObjects,manifest),manifest),manifest),manifest),manifest);
  const earlierSchema = await schemaIdentityOf(earlier, earlierObjects);
  // The CLI and native test runtime can preserve different SQL comments.
  // Compare complete object identities with Base's SQLite token normalization.
  if (product.schemaObjects !== undefined && await schemaIdentityOf(earlier, product.schemaObjects) !== earlierSchema) {
   throw new PortabilityError('legacy_schema_object_inventory');
  }
  const gap=product.schemaObjects!==undefined && later.migrations.includes(keyMetadataMigration) && !manifest.migrations?.includes(keyMetadataMigration)
   && manifest.migrations?.includes(memberIdentityMigration) && manifest.migrations.includes(captureSourcesMigration)
   ? {migration:keyMetadataMigration,schema:earlierSchema} : undefined;
  // Normalize this positively matched native inventory to the destination. The
  // original binding and source history are checked before finalize; platform
  // bookkeeping is never installed as product data or presented as new history.
  const {migrations:sourceMigrations,migrationLedger:sourceLedger,...original}=manifest;
  const tables=current.tables.map((table:any)=>({...table,count:product.tables.find((old:any)=>old.name===table.name)?.count??0}));
  const excludedColumns=Object.fromEntries(Object.entries(manifest.excludedColumns).filter(([table])=>!platformTable(table)));
  return {manifest:{...original,schemaObjects:current.schemaObjects,schema:await schemaIdentityOf(tables,current.schemaObjects),tables,excludedColumns},gap};
 }
 return null;
}
async function importRecords(service: any, source: ReadableStream<Uint8Array>, db?: D1Database, laterJournal?: LaterJournal) {
 let id, closing, binding: any, complete = false, rewritten = false;
 let translated:any=null,projection:any=null,gap;const sourceLedger=ledgerReader(),translatedParts:any[]=[];
 const columnDefaults=new Map<string,Record<string,unknown>>();
 const archivedColumns=new Map<string,string[]>();
 try {
  for await (const record of readArchive(source)) {
   if (record.kind === 'manifest') {
    const earlier=db ? await earlierManifest(db,record) : null;
    const manifest = retireArchiveSetupToken(earlier?.manifest ?? record, portabilityPolicy.requiredConfiguration);
    if(earlier){translated=record;gap=earlier.gap;sourceLedger.add(record);}
    if(earlier)for(const [table,field,value] of [['repairs','recorded_by','owner'],['grouping_proposals','prepared_by',null],['feedback','private_data',null],[dependencyInstallTable,'keys_sealed',oldDependencyColumns.keys_sealed],[dependencyInstallTable,'key_ids',oldDependencyColumns.key_ids]] as const){
     const archived=record.tables.find((entry:any)=>entry.name===table);
     if(archived&&!archived.columns.some((column:any)=>column.name===field)){columnDefaults.set(table,{...columnDefaults.get(table),[field]:value});archivedColumns.set(table,archived.columns.map((column:any)=>column.name).sort());}
    }
    rewritten = manifest !== record;
    if(translated)projection=manifest;else {binding = new ArchiveVerifier(manifest); id = await service.imports.create(manifest);}
   }
   else if (record.kind === 'part') {
    // readArchive verifies the original bytes; bind translated parts to the
    // recognized current inventory using only this migration's exact defaults.
    if(translated)sourceLedger.add(record);
    const items=translated?record.items.filter((item:any)=>item.kind!=='row'||!platformTable(item.table)):record.items;
    const part=translated||columnDefaults.size?await makePart(translated?translatedParts.length:record.index,items.map((item:any)=>{
     if(item.kind!=='row'||!columnDefaults.has(item.table))return item;
     if(canonicalJson(Object.keys(item.row).sort())!==canonicalJson(archivedColumns.get(item.table)))throw new PortabilityError('legacy_column_inventory');
     return {...item,row:{...item.row,...columnDefaults.get(item.table)}};
    })):record;
    if(translated){if(part.items.length)translatedParts.push(part)}else{binding.add(part); await service.imports.uploadPart(id, part.index, part);}
   }
   else closing = record;
  }
  if (!closing) throw new Error('Archive closing record missing');
  // A migrated schema or retired setup token changes the content and archive hashes;
  // readArchive has already verified the original archive's closing hashes
  // above, and finalize binds the staged parts to the manifest actually created.
  if(translated)return await restoreTranslatedProjection(service,translated,projection,translatedParts,sourceLedger.ledgers(),laterJournal,gap);
  await service.imports.finalize(id, { archiveHash: binding.digest(), ...(rewritten ? {} : { contentHash: closing.contentHash }), ...(laterJournal ? { laterJournal } : {}) }); complete = true;
 } finally { if (id && !complete) await service.imports.abort(id); }
}
async function templateManifest(service:any){
 let manifest:any;for await(const record of readArchive(await archiveStream(service)))if(record.kind==='manifest')manifest=record;
 return manifest;
}
async function legacyRecords(input: any, value: unknown) {
 const service=await portability(input.db,false,input.migrationProvider),legacy=await validateArchive(value);
 const data:Record<string,any[]>={sentry_transactions:[],...legacy,...Object.fromEntries(deliveryTables.map(table=>[table,[]])),alerts:legacy.alerts.map((row:any)=>({...row,payload:null})),alert_rules:[],alert_history:[],repairs:[],repair_checks:[],rer_erasure_operations:[],...emptyLinkTables(),...emptyExecutionTables()};
 const template=await templateManifest(service);
 return restoreRows(service,data,{...template,sourceIdentity:crypto.randomUUID(),epoch:0,journal:[],exportedAt:new Date().toISOString()});
}
async function restoreRows(service:any,data:Record<string,any[]>,input:any){
 const manifest={...input,tables:input.tables.map((table:any)=>({...table,count:data[table.name].length}))};
 const parts: any[] = []; let items: any[] = [], size = 0;
 for (const table of manifest.tables) for (const [index, row] of data[table.name].entries()) {
  const item = { kind: 'row', table: table.name, index, row, ...(table.rowidAlias ? { rowid: index + 1 } : {}) };
  const bytes = new TextEncoder().encode(JSON.stringify(item)).length;
  if (items.length && (size + bytes > 1024 * 1024 || items.length >= 500)) { parts.push(await makePart(parts.length, items)); items = []; size = 0; }
  items.push(item); size += bytes;
 }
 if (items.length) parts.push(await makePart(parts.length, items));
 manifest.partCount = parts.length;
 let id, complete = false;
 const binding = new ArchiveVerifier(manifest); for (const part of parts) binding.add(part);
 try { id = await service.imports.create(manifest); for (const part of parts) await service.imports.uploadPart(id, part.index, part); await service.imports.finalize(id, { archiveHash: binding.digest() }); complete = true; }
 finally { if (id && !complete) await service.imports.abort(id); }
}
export type LaterJournal = { sourceIdentity: string; epoch: number; journal: string[] };
/** A later archive of the same installation: its verified manifest's erasure journal also fences this restore. */
export async function laterJournalOf(source: ReadableStream<Uint8Array>): Promise<LaterJournal> {
 let later: LaterJournal | undefined;
 for await (const record of readArchive(source)) if (record.kind === 'manifest') later = { sourceIdentity: record.sourceIdentity, epoch: record.epoch, journal: record.journal };
 if (!later) throw new PortabilityError('later_journal');
 return later;
}
export async function restoreStream(service: any, source: ReadableStream<Uint8Array>, laterJournal?: LaterJournal) {
 await restoreArchive(service, source, laterJournal);
 // An archive made before short IDs restores its issues without them: they are numbered
 // now, in first-seen order, as migration 0059 numbered the source. Current archives keep theirs.
 await ensureShortIds(service.db, undefined, true);
 await ensureIssuePriorities(service.db);
 await ensureRecurrenceBoundaries(service.db);
}
/** The archive restore alone, as releases before short IDs ran it. */
export async function restoreArchive(service: any, source: ReadableStream<Uint8Array>, laterJournal?: LaterJournal) {
 const [probe, input] = source.tee();
 const reader = probe.getReader(); let prefix = '', done = false;
 try {
  while (!prefix.includes('\n') && !done && prefix.length <= 16 * 1024 * 1024) {
   const chunk = await reader.read(); done = chunk.done; if (chunk.value) prefix += new TextDecoder().decode(chunk.value, { stream: !done });
  }
 } finally { void reader.cancel(); }
 let first; try { first = JSON.parse(prefix.split('\n')[0]); } catch { /* Pretty legacy JSON is decoded below. */ }
 // Only a current or later-additive archive carries the journal identity a later archive can extend.
 if(laterJournal&&(first?.kind!=='manifest'||isPreviousSchema(first.schema)))throw new PortabilityError('later_journal');
 if(first?.kind==='manifest'&&isPreviousSchema(first.schema)){
  const previous=await readPreviousArchive(input),legacy=await portability(service.db,false,service.migrationProvider);
  const normalized=await normalizePreviousArchive(previous,await templateManifest(legacy));
  return restoreRows(legacy,normalized.data,normalized.manifest);
 }
 if (first?.kind === 'manifest') {
  const carried = Array.isArray(first.payloads) && first.payloads.some((payload: any) => payload?.name === SAFE_AUDIT_PAYLOAD);
  return importRecords(carried ? service : await portability(service.db, false, service.migrationProvider), input, await earlierManifest(service.db, first) ? service.db : undefined, laterJournal);
 }
 const legacyReader = input.getReader(); let count = 0, text = ''; const decoder = new TextDecoder();
 try {
  for (;;) { const next = await legacyReader.read(); if (next.done) break; count += next.value.length; if (count > 16 * 1024 * 1024) throw new Error('Legacy archive exceeds 16 MiB'); text += decoder.decode(next.value, { stream: true }); }
  text += decoder.decode(); return await legacyRecords(service, JSON.parse(text));
 } finally { await legacyReader.cancel(); }
}
