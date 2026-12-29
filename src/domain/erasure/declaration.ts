import { defineErasure } from '../../modules/erasure/index.mjs';
import { erasureCompletionFact } from './audit-fact';
import { projectQualificationRetention } from './receiver-qualification.mjs';
import { retainedAgentArtifacts } from '../agent-door/artifacts';
import { installerGrantBindings, installerGrantTable, installerIssueTarget, installerReplayRetention } from '../agent-door/artifact-map.mjs';

// ERASE-001 (Base BASE-DATA-003) project erasure. The selected project and every row that
// depends on it are deleted through Base erasure, so each deleted row also gets
// its portability tombstone. Only an imported project has Sentry-import
// targets, and its erasure commits in one import-kit batch, so targets and the
// native rows they name leave together inside the fence.
const fromProject = (table: string) => ({ table, from: 'projects', on: { project: 'id' } });
const integration = (table: string) => ({ table, from: 'projects', where: "namespace='spool.'||?", params: ['id'] });
// Surviving project audit rows are detached here and labelled with the
// operation's random label by `statements` once the project row is gone.
export const ERASED_AUDIT_PENDING = '{"erasure":"pending"}';

export const projectErasure = defineErasure({
 entity: 'project',
 root: { table: 'projects' },
 edges: [
  fromProject('spool_pending_roster_scopes'),
  fromProject('spool_standing_requests'),
  {table:'spool_import_proposals',from:'projects',where:"project=? OR EXISTS(SELECT 1 FROM json_each(payload,'$.grants') g WHERE json_extract(g.value,'$.project')=?) OR EXISTS(SELECT 1 FROM json_each(payload,'$.projects') p WHERE p.value=?)",params:['id','id','id']},
  ...['spool_notification_preferences','issue_recurrence_boundaries','issue_suppressions','issue_comments','issue_subscriptions','recurrence_policies','issue_priorities','issue_activity'].map(fromProject),
  // Multi-project definitions retain their other widgets; a sole-project item
  // and all its grants leave with the last project they describe.
  {table:'spool_reporting_items',from:'projects',where:'EXISTS(SELECT 1 FROM spool_reporting_projects r WHERE r.item=spool_reporting_items.id AND r.project=?) AND NOT EXISTS(SELECT 1 FROM spool_reporting_projects r WHERE r.item=spool_reporting_items.id AND r.project<>?)',params:['id','id']},
  {table:'spool_reporting_shares',from:'spool_reporting_items',on:{item:'id'}},
  {table:'spool_reporting_shares',from:'spool_project_teams',where:"kind='team' AND target=? AND item IN (SELECT item FROM spool_reporting_projects WHERE project=?) AND NOT EXISTS(SELECT 1 FROM spool_reporting_projects r JOIN spool_project_teams t ON t.project=r.project WHERE r.item=spool_reporting_shares.item AND r.project<>? AND t.organization=? AND t.team=?)",params:['team','project','project','organization','team']},
  ...['spool_reporting_projects','spool_reporting_widgets'].map(fromProject),
  {table:'spool_follow_up_alternates',from:'projects',on:{project:'id'}},
  {table:'spool_team_mail',from:'projects',where:"EXISTS(SELECT 1 FROM json_each(spool_team_mail.projects) p WHERE p.value=?)",params:['id']},
  ...['spool_team_digest_settings','spool_team_snoozes','spool_team_mail'].map(table=>({table,from:'spool_project_teams',
   where:'organization=? AND team=? AND NOT EXISTS(SELECT 1 FROM spool_project_teams t WHERE t.organization=? AND t.team=? AND t.project<>?)',params:['organization','team','organization','team','project']})),
  {table:'spool_team_snoozes',from:'issues',where:"scope='issue' AND target=?",params:['id']},
  {table:'spool_team_snoozes',from:'alert_rules',where:"scope='rule' AND target=?",params:['id']},
  ...['spool_native_audit_actors','spool_native_approvals','spool_agent_custody','spool_agent_operations','spool_project_grants','spool_project_teams','spool_service_scopes'].map(fromProject),
  {table:installerGrantTable,from:'projects',where:`id IN (SELECT id FROM ${installerGrantBindings} WHERE project=?)`,params:['id']},
  fromProject(installerGrantBindings),
  {table:installerGrantBindings,from:installerGrantTable,on:{id:'id'}},
  fromProject(installerIssueTarget),
  { table: 'spool_service_credentials', from: 'credentials', on: { hash: 'hash' } },
  ...['key_rate_limits','key_rate_usage','source_map_builds','source_map_build_files','artifact_storage_settings','native_symbols','native_debug_files'].map(fromProject),
  // TEAM-004 short IDs and commit citations, including commit author and message.
  ...['sentry_transactions','alert_target_destinations','alert_intent_recipients','alert_metric_states','alert_metric_events','restored_work','alert_reactivation_markers','scrubbing_policies','scrubbing_previews','scrubbing_changes','alert_rule_configs','alert_rule_previews','alert_decisions','retention_runs','review_stamps','review_views','retention_policies','identity_policies','event_identities','project_identity_keys','health_sessions','health_aggregates','slack_destinations','slack_delivery_meta','suspect_decisions','checkin_routes','checkin_links','loader_settings','short_id_prefixes','issue_short_ids','issue_short_id_moves','commits','release_commits','commit_links','repository_link_log','commit_sharing'].map(fromProject),
  // SRC-003: staged upload chunks, assembly receipts and the CLI's release and deploy records.
  ...['sentry_upload_chunks','sentry_assemblies','sentry_releases','sentry_deploys'].map(fromProject),
  ...['alert_history_dirty','follow_up_alert_work','follow_up_settings','follow_up_feed_custody','follow_up_attention','follow_up_notices','follow_up_notice_meta','follow_up_attempts','follow_up_fix_steps','follow_up_deployment_attempts','release_order_keys','audit_actor_links','deployment_steps','deployment_notices','deployment_runs','deployment_actors','release_policies','release_metadata','release_builds','issue_resolutions','grouping_policies','grouping_proposals', 'feedback', 'inbound_filter_policies', 'events', 'capture_sources', 'dry_runs', 'issues', 'releases', 'artifacts', 'outcomes', 'credentials', 'browser_origins', 'browser_origin_guards', 'sentry_project_aliases',
   'grouping_routes', 'grouping_corrections', 'event_grouping', 'issue_assignments', 'suppression_policies', 'event_suppressions', 'deployment_path_mappings', 'deployment_manifests', 'alerts', 'alert_provider_events','alert_digest_settings','alert_snoozes','alert_suppressed','alert_scheduled_mail','alert_destination_tests','alert_destinations', 'alert_rules', 'alert_cursors', 'alert_expansion_cursors', 'alert_history', 'alert_intents', 'alert_mail_jobs', 'repairs', 'repair_checks',
   'reproducers', 'reproducer_runs', 'reproducer_run_tokens', 'fix_workflows', 'fix_leases', 'fix_delegations', 'fix_receipts', 'exposures'].map(fromProject),
  { table: 'alert_mail_attempts', from: 'alert_mail_jobs', on: { delivery_id: 'id' } },
  ...['rer_mail_event_receipts','rer_mail_event_states','alert_provider_pending'].map(table=>({table,from:'projects',on:{event_namespace:'id'}})),
  // Summaries the 0121 triggers keep from this project's rows.
  ...['spool_capacity_counts','issue_client_drops'].map(fromProject),
  // Development mail captured for this project's alert deliveries.
  { table: 'rer_mail_development_outbox', from: 'alert_mail_jobs', where: "CASE WHEN json_valid(message) THEN json_extract(message,'$.deliveryId') END=?", params: ['id'] },
  // The dev-minted mark of a deleted project credential.
  { table: 'oa_dev_credentials', from: 'credentials', where: "credential='credentials' AND id=?", params: ['hash'] },
  ...['integration_deliveries', 'integration_attempts', 'integration_resolutions', 'integration_replays', 'integration_tokens', 'integration_token_events', 'integration_token_usage'].map(integration),
  // One predicate per project, never one query per event: import targets name
  // the project directly, or by the project in their JSON key, or by issue.
  { table: 'sentry_import_targets', from: 'projects', where: "(kind='project' AND id=?) OR (CASE WHEN kind IN ('release','event') THEN json_extract(id,'$[0]') END=?) OR (kind='issue' AND id IN (SELECT id FROM issues WHERE project=?)) OR (kind='import-proposal' AND id IN (SELECT id FROM spool_import_proposals WHERE project=? OR EXISTS(SELECT 1 FROM json_each(payload,'$.grants') g WHERE json_extract(g.value,'$.project')=?) OR EXISTS(SELECT 1 FROM json_each(payload,'$.projects') p WHERE p.value=?)))", params: ['id', 'id', 'id', 'id', 'id', 'id'] },
 ],
 redact: [
  { table: 'audit', from: 'projects', on: { project: 'id' }, set: { project: null, detail: ERASED_AUDIT_PENDING }, reason: 'Project audit entries survive with their kind and time only, under a random label that cannot be joined back to the project.' },
  { table: 'alert_scheduler', from: 'projects', where: 'last_project=?', params: ['id'], set: { last_project: '' }, reason: 'The alert scheduler cursor keeps no project identifier.' },
  { table: 'alert_scheduler', from: 'alert_rules', where: 'last_spike_rule=?', params: ['id'], set: { last_spike_rule: '' }, reason: 'The spike scheduler cursor keeps no rule identifier.' },
 ],
 retain: [
  {table:'spool_roster_sign_in_links',reason:'Short-lived native sign-in challenges belong to the organization. Project erasure removes the erased scopes before confirmation.'},
  {table:'spool_pending_roster_members',reason:'The native organization keeps its admitted members. Each erased project loses its pending scopes.'},
  {table:'spool_local_owner_passkeys',reason:'Local owner passkeys belong to the installation owner and are excluded from private archives.'},
  {table:'spool_local_invite_links',reason:'Encrypted local invitation custody belongs to the organization, not a project. Native expiry and revocation remain authoritative; owner erasure deletes this custody and private archives exclude it.'},
  installerReplayRetention,
  projectQualificationRetention,
  ...retainedAgentArtifacts,
  {table:'spool_audit_events',reason:'Safe chronology retains random actor and subject labels, action, time and outcome only; private attribution links are erased.'},
  { table: 'oa_operators', reason: 'The installation owner stays: project erasure preserves installation authority.' },
  { table: 'spool_read_versions', reason: 'An installation-wide change token for the issue list; it names no project and holds random text only.' },
  { table: 'spool_work_gates', reason: 'Installation-wide change counters for scheduled sweeps; they name no project.' },
  { table: 'oa_bootstrap', reason: 'The one-owner claim ledger stays with the installation.' },
  { table: 'oc_owner_claims', reason: 'The managed owner-claim ledger stays with the installation.' },
  { table: 'rer_erasure_operations', reason: 'Erasure receipts keep counts and times only.' },
  { table: 'ik_door_settings', reason: 'Installation Business import opt-in stays with the owner.' },
  { table: 'ik_door_revoked_keys', reason: 'Revoked Business signing keys stay revoked.' },
  // As in Base's own retirement: one grant row per Business request, so erasing them inside the
  // imported project's single import-kit batch would outgrow its 1,000-statement request.
  { table: 'ik_door_grants', reason: 'Records of used Business grants stay so no grant can be used twice; they hold an action, key ID, expiry and namespace name, never record content.' },
 ],
 // One erasure at a time, so pending audit entries always get their own label.
 hold: async ({ db }) => await db.prepare("SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete' LIMIT 1").first() ? 'erasure_in_progress' : null,
 statements: async ({ db, label }) => [db.prepare('UPDATE audit SET detail=json_object(\'erasure\',?) WHERE project IS NULL AND detail=?').bind(label, ERASED_AUDIT_PENDING), await erasureCompletionFact(db)],
});

// Exceptions that are not tables: shown in the preview and the receipt.
export const erasureExceptions = [
 'Other projects stay: they lie outside the selected project.',
 'A one-way fingerprint of each deleted record stays, so an older archive is refused if someone tries to restore it.',
 'Already downloaded archives, delivered mail, provider records, D1 Time Travel and backups, raw database imports and destination secrets (ALERT_DESTINATIONS) lie outside this installation and are not deleted.',
 'A brand-new installation given only an older archive cannot recognise this erasure; give it the newer archive as a later journal.',
];
