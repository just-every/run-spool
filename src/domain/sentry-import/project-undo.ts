import { importedAlertPrefix } from '../alerts/import-state.ts';
import { importedPrioritySql, importedSuppression } from './issue-decision';
import type { D1Database, D1Sql } from '../../modules/import-kit/src/d1/types';

const owned = (kind: string, id: string) => `EXISTS(SELECT 1 FROM owned o WHERE o.kind='${kind}' AND o.id=${id})`;
const alert = (id: string) => `EXISTS(SELECT 1 FROM owned_alerts a WHERE a.id=${id} AND a.project=p.id)`;
const release = (name: string) => `EXISTS(SELECT 1 FROM owned o WHERE o.kind='release'
 AND json_extract(o.id,'$[0]')=p.id AND json_extract(o.id,'$[1]')=${name})`;

// The importer or a native read derives these rows. Each substantive exception
// ties the row to the reversing job, including approved source alert defaults.
const importOwned: Record<string,string> = {
 issues:owned('issue','t.id'),
 events:`EXISTS(SELECT 1 FROM owned o WHERE o.kind='event' AND json_extract(o.id,'$[0]')=p.id AND json_extract(o.id,'$[1]')=t.id)`,
 releases:release('t.name'),
 spool_import_proposals:owned('import-proposal','t.id'),
 spool_project_teams:`EXISTS(SELECT 1 FROM sentry_import_targets m WHERE m.kind='project' AND m.id=p.id
  AND (t.organization=json_extract(m.source,'$.directoryTeam.workspace') AND t.team=json_extract(m.source,'$.directoryTeam.team')
   OR json_extract(m.source,'$.directoryTeam') IS NULL AND t.team='Default team'))`,
 spool_pending_roster_scopes:`EXISTS(SELECT 1 FROM owned o JOIN spool_import_proposals m ON m.id=o.id JOIN json_each(m.payload,'$.grants') g
  WHERE o.kind='import-proposal' AND m.kind='member' AND t.member=m.id
   AND json_extract(m.payload,'$.directory.state')='active'
   AND json_extract(g.value,'$.project')=p.id AND json_extract(g.value,'$.role')=t.role)`,
 issue_priorities:`t.manual IS ${importedPrioritySql('t.issue')} AND ${owned('issue','t.issue')}`,
 issue_suppressions:`t.id='${importedSuppression('')}'||t.issue AND ${owned('issue','t.issue')}`,
 issue_activity:`t.kind='state' AND t.actor_kind='service' AND ${owned('issue','t.issue')}`,
 issue_short_ids:`t.assigned=t.issue AND ${owned('issue','t.issue')}`,
 release_order_keys:release('t.release'),
 alert_rules:alert('t.id'),
 alert_target_destinations:alert("substr(t.id,1,length(t.id)-7)")+" AND t.id GLOB '*-target'",
 audit:`t.kind='alert_rule_created' AND ${alert("CASE WHEN json_valid(t.detail) THEN json_extract(t.detail,'$.rule') END")}`,
 spool_native_audit_actors:`EXISTS(SELECT 1 FROM audit a WHERE a.id=t.audit_id AND a.kind='alert_rule_created'
  AND ${alert("CASE WHEN json_valid(a.detail) THEN json_extract(a.detail,'$.rule') END")})`,
 alerts:`t.kind IN ('spike','metric') AND ${alert("json_extract(t.payload,'$.rule.id')")}`,
 follow_up_feed_custody:`EXISTS(SELECT 1 FROM alerts a WHERE a.id=t.alert AND a.kind IN ('spike','metric') AND ${alert("json_extract(a.payload,'$.rule.id')")})`,
 ...Object.fromEntries(['alert_cursors','alert_rule_configs','alert_rule_previews','alert_metric_states','alert_metric_events','alert_decisions']
  .map(name=>[name,alert('t.rule_id')])),
};
const derived = new Set(['sentry_project_aliases','short_id_prefixes','spool_capacity_counts','issue_client_drops','audit_actor_links','retention_runs']);
const namespaceLinks: Record<string,string> = {
 ...Object.fromEntries(['integration_deliveries','integration_attempts','integration_resolutions','integration_replays','integration_tokens',
  'integration_token_events','integration_token_usage'].map(name=>[name,"t.namespace='spool.'||p.id"])),
 ...Object.fromEntries(['rer_mail_event_receipts','rer_mail_event_states','alert_provider_pending'].map(name=>[name,'t.event_namespace=p.id'])),
 spool_team_mail:'EXISTS(SELECT 1 FROM json_each(t.projects) e WHERE e.value=p.id)',
};
const identifier = (value: string) => '"' + value.replaceAll('"','""') + '"';

export function projectColumns(tables:{name:string;sql:string}[]) {
 return tables.flatMap(({name:tableName,sql})=>[...sql.matchAll(/(?:\(|,)\s*["`\[]?(project|project_id)["`\]]?\s+(?:TEXT|INTEGER|BLOB|REAL|NUMERIC|ANY)\b/gi)]
  .map(match=>({tableName,columnName:match[1].toLowerCase()})));
}

export async function projectUndoCheck(db:D1Database,jobId:string, legacyAliases?:string[][], approvedRules?:'separate') {
 // Include relations added by later migrations. Only schema-owned names enter
 // SQL, and the job id remains a parameter. D1 serves the schema declarations
 // without permitting table-valued PRAGMAs.
 const {results} = await db.prepare("SELECT name,sql FROM sqlite_schema WHERE type='table' AND sql IS NOT NULL ORDER BY name")
  .all<{name:string;sql:string}>();
 const selects = projectColumns(results).filter(r=>!derived.has(r.tableName)).map(({tableName,columnName})=>{
  const allowed = tableName==='issue_short_ids' && legacyAliases?.length
   ? `(${importOwned.issue_short_ids}) OR (t.assigned=t.issue AND NOT EXISTS(SELECT 1 FROM issues WHERE id=t.issue)
    AND NOT EXISTS(SELECT 1 FROM issue_short_id_moves WHERE short_id=t.short_id)
    AND EXISTS(SELECT 1 FROM json_each(?) a WHERE json_extract(a.value,'$[0]')=t.project AND json_extract(a.value,'$[1]')=t.issue))`
   : importOwned[tableName];
  // The qualified path owns exactly the disabled definition and config.
  // Its per-proposal closure checks every column and forbids native attachments.
  const retainedRule=approvedRules==='separate' && ['alert_rules','alert_rule_configs'].includes(tableName)
   ? `EXISTS(SELECT 1 FROM owned o JOIN spool_import_proposals a ON a.id=o.id AND a.kind='alert'
      WHERE o.kind='import-proposal' AND a.project=p.id AND '${importedAlertPrefix}'||a.id=t.${tableName==='alert_rules'?'id':'rule_id'})` : undefined;
  return `SELECT 1 FROM ${identifier(tableName)} t WHERE t.${identifier(columnName)}=p.id${allowed?` AND NOT coalesce((${retainedRule??allowed}),0)`:''}`;
 });
 for (const [table,condition] of Object.entries(namespaceLinks)) selects.push(`SELECT 1 FROM ${identifier(table)} t WHERE ${condition}`);
 selects.push(`SELECT 1 FROM spool_import_proposals t WHERE NOT ${owned('import-proposal','t.id')} AND (
  EXISTS(SELECT 1 FROM json_each(t.payload,'$.grants') g WHERE json_extract(g.value,'$.project')=p.id)
  OR EXISTS(SELECT 1 FROM json_each(t.payload,'$.projects') g WHERE g.value=p.id))`);
 // Group the checks to keep SQL expression depth bounded. One statement
 // witnesses the whole project set and stops after the first matching group.
 const chunks:string[]=[];
 for (let start=0;start<selects.length;start+=12) {
  const tests=selects.slice(start,start+12).map(select=>`EXISTS(${select})`);
  chunks.push(`WHEN (${tests.join(' OR ')}) THEN 1`);
 }
 const query = `WITH owned AS (
  SELECT target_kind AS kind,target_id AS id,json_type(record_json,'$.before') AS previous FROM ik_provenance
   WHERE job_id=? AND destination='spool-owner' AND reversed=0
 ), owned_alerts AS (
  SELECT '${importedAlertPrefix}'||a.id AS id,a.project FROM owned o JOIN spool_import_proposals a ON a.id=o.id
   WHERE o.kind='import-proposal' AND a.kind='alert' ${approvedRules==='separate'?'AND 0':''}
 )
 SELECT p.id FROM owned p WHERE p.kind='project' AND coalesce(p.previous,'null')='null'
  AND (CASE ${chunks.join(' ')} ELSE 0 END)=1`;
 const params=legacyAliases?.length?[jobId,JSON.stringify(legacyAliases)]:[jobId];
 return {
  async blocked() {
   const rows=await db.prepare(query).bind(...params).all<{id:string}>();
   return rows.results.map(row=>row.id);
  },
  remaining:{sql:`NOT EXISTS(${query})`,params} as D1Sql,
  guard:{sql:`CASE WHEN EXISTS(SELECT 1 FROM ik_jobs WHERE id=? AND state='completed') THEN NOT EXISTS(${query}) ELSE 1 END`,params:[jobId,...params]} as D1Sql,
 };
}
