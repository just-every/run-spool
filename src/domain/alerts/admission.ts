import { importedAlertPrefix, localImportDestination } from './import-state';
import { levelTagSql } from './filters';
import { regressionSql } from '../releases/order';
import { configSql, statement as s } from './types';
import { issueLink, publicOrigin } from './payload';
import { captureFact } from './capture-history';
import { primaryShortIdSql } from '../short-ids/lookup';
import { commitResolutionSql } from '../commits/sharing';
const retentionGap = (since: string) => `EXISTS(
  SELECT 1 FROM audit gap WHERE gap.project=i.project AND gap.kind='retention_gap'
   AND json_extract(gap.detail,'$.removed')>0 AND (${since}>=i.first_seen OR EXISTS(
    SELECT 1 FROM grouping_corrections correction WHERE correction.project=i.project AND correction.state IN ('applied','undone')
     AND (json_extract(correction.plan,'$.target')=i.id OR EXISTS(
      SELECT 1 FROM json_each(correction.plan,'$.issues') member WHERE json_extract(member.value,'$.id')=i.id)))))`;
// Newest first: a steady environment is found at once, however long the issue's history elsewhere.
const noOtherCapture = (own: string, among: string) => [`events e INDEXED BY events_project_issue_received WHERE e.project=i.project AND e.issue=i.id`,
 // Events a grouping correction moved away keep their original issue here; the few corrected rows lead.
 `event_grouping g CROSS JOIN events e ON e.project=g.project AND e.id=g.event AND e.occurrence=g.occurrence WHERE g.project=i.project AND g.original_issue=i.id`,
].map(source=>`
 AND NOT EXISTS(SELECT 1 FROM ${source} AND ${among}
  AND NOT (${own})
  AND NOT EXISTS(SELECT 1 FROM event_suppressions x WHERE x.project=e.project AND x.event=e.id AND x.occurrence=e.occurrence))`).join('');
// Lifetime facts survive retention. Without them, a legacy retention gap is
// unknown history, never proof that a later capture is the issue's first.
const firstUnsuppressedAlert = `NOT EXISTS(SELECT 1 FROM alerts previous WHERE previous.project=i.project AND previous.issue=i.id AND previous.kind='new_issue')
 AND NOT ${captureFact('capture_unsuppressed', 'i.id')} AND NOT ${captureFact('import_known', 'i.id')}
 AND (${captureFact('capture_history_started', 'i.id')} OR NOT ${retentionGap('gap.created')})
${noOtherCapture('e.id=? AND e.occurrence=?', 'e.historical=0')}`;
const environmentFilter = `json_extract(${configSql},'$.filters.environment')`;
export const ruleMatches = (event: string) => `(${environmentFilter} IS NULL OR ${event}.environment=${environmentFilter}) AND (json_extract(${configSql},'$.filters.release') IS NULL OR ${event}.release=json_extract(${configSql},'$.filters.release')) AND ${levelTagSql(configSql, event)}`;
// A known issue's first capture in the environment a rule names is new to that rule.
// Only retained captures prove it: once retention has reached the issue's lifetime,
// or an import already held the error, it is never called new again.
const newInEnvironment = `i.state NOT IN ('resolved','suppressed') AND EXISTS(SELECT 1 FROM events arrived
 WHERE arrived.project=i.project AND arrived.id=? AND arrived.occurrence=?
  AND EXISTS(SELECT 1 FROM alert_rules r WHERE r.project=i.project AND r.enabled=1 AND ${environmentFilter} IS NOT NULL
   AND EXISTS(SELECT 1 FROM json_each(r.kinds) WHERE value='new_issue') AND ${ruleMatches('arrived')})
  AND ${captureFact('capture_unsuppressed', 'i.id')} AND NOT ${captureFact('import_known', 'i.id')}
${noOtherCapture('e.id=arrived.id AND e.occurrence=arrived.occurrence', 'e.environment=arrived.environment')}
  AND NOT ${retentionGap("json_extract(gap.detail,'$.cutoff')")})`;
// SQL evaluates this inside event admission, so an in-flight HTTP request cannot
// commit an old received timestamp after a complete spike window was consumed.
export const receivedAtSql="CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER)";
// These statements join the real admission batch. No network or nested transaction is allowed here.
export function routeStatements(db:D1Database,alertId:string,time:number,onlyRule?:string,trigger?:{eventId:string;occurrence:string}) {
 return [s(db,`INSERT INTO alert_intents(id,project,alert_id,rule_id,rule_revision,channel,destination,body,event,created)
 SELECT a.id||'.'||r.id||'.'||r.revision,a.project,a.id,r.id,r.revision,r.channel,r.destination,a.payload,
 CASE a.kind WHEN 'new_issue' THEN 'spool.issue.new' WHEN 'regression' THEN 'spool.issue.regressed' WHEN 'reactivation' THEN 'spool.issue.reactivated' WHEN 'metric' THEN 'spool.metric.changed' ELSE 'spool.issue.spike' END,?
 FROM alerts a JOIN alert_rules r ON r.project=a.project
 WHERE a.id=? AND r.enabled=1 AND NOT (r.revision=1 AND substr(r.id,1,?)=? AND r.destination=?) AND a.payload IS NOT NULL AND (a.kind NOT IN ('spike','metric') OR json_extract(a.payload,'$.rule.revision')=r.revision) AND EXISTS(SELECT 1 FROM json_each(r.kinds) WHERE value=a.kind)
 ${onlyRule?'AND r.id=?':''} ${trigger?`AND EXISTS(SELECT 1 FROM events e WHERE e.project=a.project AND e.id=? AND e.occurrence=? AND ${ruleMatches('e')})
 -- One capture never settles how many people an error hits; the minute run routes these rules.
 AND json_extract(${configSql},'$.minUsers') IS NULL
 AND (a.kind<>'new_issue' OR ${environmentFilter} IS NOT NULL OR NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=a.issue AND ${captureFact('capture_unsuppressed', 'i.id')}))`:''}
 AND (a.kind='metric' OR COALESCE(json_extract(${configSql},'$.actionIntervalMinutes'),0)=0 OR NOT EXISTS(SELECT 1 FROM alert_intents previous JOIN alerts prior ON prior.id=previous.alert_id WHERE previous.project=a.project AND previous.rule_id=r.id AND prior.issue=a.issue AND previous.created>? - COALESCE(json_extract(${configSql},'$.actionIntervalMinutes'),0)*60000 AND previous.created<=? AND previous.alert_id<>a.id))
 ON CONFLICT(id) DO NOTHING`,time,alertId,importedAlertPrefix.length,importedAlertPrefix,localImportDestination,...(onlyRule?[onlyRule]:[]),...(trigger?[trigger.eventId,trigger.occurrence]:[]),time,time),
 s(db,`INSERT INTO alert_suppressed(delivery_id,project,snooze_id,reason,created)
 SELECT i.id,i.project,z.id,'snooze',? FROM alert_intents i JOIN alerts a ON a.id=i.alert_id
 JOIN alert_snoozes z ON z.project=i.project AND z.historical=0 AND z.resumed_at IS NULL AND z.until>?
  AND (z.scope='project' OR z.scope='issue' AND z.target=a.issue OR z.scope='rule' AND z.target=i.rule_id)
 WHERE i.alert_id=? AND i.expanded=0 ON CONFLICT(delivery_id) DO NOTHING`,time,time,alertId),
 s(db,`INSERT INTO alert_suppressed(delivery_id,project,snooze_id,reason,created)
 SELECT i.id,i.project,z.id,'team_snooze',? FROM alert_intents i JOIN alerts a ON a.id=i.alert_id
 JOIN spool_project_teams t ON t.project=i.project JOIN spool_team_snoozes z ON z.organization=t.organization AND z.team=t.team
 WHERE i.alert_id=? AND i.expanded=0 AND z.historical=0 AND z.resumed_at IS NULL AND z.until>?
  AND (z.scope='team' OR z.scope='issue' AND z.target=a.issue OR z.scope='rule' AND z.target=i.rule_id)
 ON CONFLICT(delivery_id) DO NOTHING`,time,alertId,time),
 s(db,`UPDATE alert_intents SET state='snoozed',code='snooze' WHERE alert_id=? AND expanded=0 AND id IN(SELECT delivery_id FROM alert_suppressed WHERE released_at IS NULL)`,alertId),
 s(db,`INSERT INTO alert_history(id,project,alert_id,rule_id,rule_revision,channel,destination,state,created,updated)
 SELECT id,project,alert_id,rule_id,rule_revision,channel,destination,state,created,? FROM alert_intents WHERE alert_id=? ON CONFLICT(id) DO NOTHING`,time,alertId)];
}
const admittedKind = "CASE WHEN first_capture THEN 'new_issue' WHEN reactivated THEN 'reactivation' WHEN state='resolved' THEN 'regression' ELSE 'new_issue' END";
const admitAlertSql = `WITH candidate AS (
  SELECT i.project,i.id,i.title,i.state,i.latest_release_seq,i.resolved_seq,i.state<>'resolved' AND EXISTS(SELECT 1 FROM alert_reactivation_markers m WHERE m.project=i.project AND m.issue=i.id) reactivated,${primaryShortIdSql('i')} short_id,${commitResolutionSql('i')} resolution,
   (SELECT release_seq FROM events incoming WHERE incoming.project=i.project AND incoming.id=? AND incoming.occurrence=?) current_sequence,
   EXISTS(SELECT 1 FROM events incoming WHERE incoming.project=i.project AND incoming.id=? AND incoming.occurrence=? AND ${regressionSql()}) regresses,
   (${firstUnsuppressedAlert}) AS first_capture,
   (${newInEnvironment}) AS new_environment,
   EXISTS(SELECT 1 FROM events captured WHERE captured.project=i.project AND captured.id=? AND captured.occurrence=?
    AND captured.issue=i.id AND captured.historical=0
    AND NOT EXISTS(SELECT 1 FROM event_suppressions receipt WHERE receipt.project=captured.project AND receipt.event=captured.id AND receipt.occurrence=captured.occurrence)) AS current_unsuppressed
  FROM issues i WHERE i.id=? AND i.project=? AND i.algorithm IN ('js-frame-v1','python-frame-v1','go-frame-v1','sentry-chain-v1')
 )
 INSERT INTO alerts(id,project,issue,kind,created,payload)
 SELECT ?,project,id,${admittedKind},?,
  json_object('schema','spool.alert.v1','alertId',?,'kind',${admittedKind},
   'projectId',project,'issueId',id,'occurredAt',?,'title',title,'release',json_object('name',?,'build',?,'sequence',current_sequence),'issueUrl',?,'shortId',short_id,'resolution',json(resolution),'trigger',json_object('event',?,'occurrence',?))
 FROM candidate WHERE current_unsuppressed=1 AND state<>'suppressed'
  AND (first_capture=1 OR reactivated=1 OR (state='resolved' AND regresses=1) OR new_environment=1)`;

export function admissionAlerts(db:D1Database,input:{alertId:string;project:string;issue:string;eventId:string;occurrence:string;release:string;build:string;sequence:number;time:number;origin?:string}) {
 const {alertId:id,project,issue,eventId,occurrence,release,build,time}=input;
 const alert=s(db,admitAlertSql,
 ...Array.from({length:6},()=>[eventId,occurrence]).flat(),issue,project,id,time,id,new Date(time).toISOString(),release,build,issueLink(publicOrigin(input.origin),project,issue),eventId,occurrence);
 const route=routeStatements(db,id,time,undefined,{eventId,occurrence});
 return {routing:route[0],statements:[alert,...route,
  s(db,"DELETE FROM alert_reactivation_markers WHERE project=? AND issue=? AND EXISTS(SELECT 1 FROM alerts WHERE id=? AND kind IN ('reactivation','regression'))",project,issue,id)]};
}
