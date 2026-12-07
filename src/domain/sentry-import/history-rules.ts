import type {D1Sql} from '../../modules/import-kit/src/d1/types';
import {canonicalJson} from '../../modules/import-kit/src/provenance/identity';
import type {TargetEffect} from '../../modules/import-kit/src/types';
import {importedAlertPrefix,missingImportDestination} from '../alerts/import-state';
import type {Rule} from '../alerts/types';
import type {AlertProposal} from './alert-rules';

// The qualified import creates only a historical definition. Source delivery
// actions stay in the proposal. No waiting state, cursor or real destination
// can activate it after an event, sign-in or scheduler tick.
export function historicalRule(effect:Pick<TargetEffect,'targetKind'|'targetId'|'value'>):Rule|null {
 if (effect.targetKind!=='import-proposal') return null;
 const {native}=effect.value as {native:{kind:string;project:string;created:number;payload:string}};
 if (native.kind!=='alert') return null;
 const proposal=JSON.parse(native.payload) as AlertProposal;
 const settings=proposal.settings;
 if (!settings || proposal.omissions.some(item=>item.reason!=='Rule is disabled in the source' &&
  !/\/actions(?:\/|$)/.test(item.path))) return null;
 return {id:importedAlertPrefix+effect.targetId,project:native.project,revision:1,name:proposal.name,enabled:0,
  channel:'mail',destination:missingImportDestination,kinds:canonicalJson(settings.kinds),
  window_ms:settings.windowMs,threshold:settings.threshold,created:native.created,updated:native.created,
  config:canonicalJson(settings.config)};
}

const columns=['id','project','revision','name','enabled','channel','destination','kinds','window_ms','threshold','created','updated'] as const;
export function writeHistoricalRule(effect:Pick<TargetEffect,'targetKind'|'targetId'|'value'>):D1Sql[] {
 const rule=historicalRule(effect);
 if (!rule) return [];
 return [
  {sql:`INSERT INTO alert_rules(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`,params:columns.map(key=>rule[key])},
  {sql:'INSERT INTO alert_rule_configs(rule_id,project,revision,config) VALUES(?,?,?,?)',
   params:[rule.id,rule.project,rule.revision,rule.config]},
 ];
}

export function removeHistoricalRule(id:string):D1Sql[] {
 const own="EXISTS(SELECT 1 FROM spool_import_proposals WHERE id=? AND kind='alert')";
 return [
  {sql:'DELETE FROM alert_rule_configs WHERE rule_id=? AND '+own,params:[importedAlertPrefix+id,id]},
  {sql:'DELETE FROM alert_rules WHERE id=? AND '+own,params:[importedAlertPrefix+id,id]},
 ];
}

const ruleId=`('${importedAlertPrefix}'||x.id)`;
const children=['alert_cursors','alert_metric_states','alert_metric_events','alert_decisions','alert_rule_previews','alert_history','alert_intents'];
// 'current' contains the reviewed native target, expected derived rule and
// this job's unreversed provenance. Hold all independently authored children,
// even for rule definitions on a project that predates this particular job.
// SQLite bounds expression depth in workerd. Keep each independent check a
// separate CASE arm, including each row in the dependant-table catalogue.
export const historicalRuleConflicts=`
 SELECT 1 FROM current x WHERE x.kind='import-proposal' AND json_extract(x.native,'$.kind')='alert'
 AND CASE
 WHEN EXISTS(SELECT 1 FROM alert_rules r WHERE r.id=${ruleId})<>(x.applied AND x.rule IS NOT NULL) THEN 1
 WHEN EXISTS(SELECT 1 FROM alert_rule_configs c WHERE c.rule_id=${ruleId})<>(x.applied AND x.rule IS NOT NULL) THEN 1
 WHEN x.applied AND x.rule IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM alert_rules r WHERE r.id=${ruleId}
   AND json_array(${columns.map(key=>`r.${key}`).join(',')})=
       json_array(${columns.map(key=>`json_extract(x.rule,'$.${key}')`).join(',')})) THEN 1
 WHEN x.applied AND x.rule IS NOT NULL AND NOT EXISTS(SELECT 1 FROM alert_rule_configs c WHERE c.rule_id=${ruleId}
  AND c.project=x.project AND c.revision=1 AND c.config IS json_extract(x.rule,'$.config')) THEN 1
 ${children.map(table=>`WHEN EXISTS(SELECT 1 FROM ${table} t WHERE t.rule_id=${ruleId}) THEN 1`).join('\n ')}
 WHEN EXISTS(SELECT 1 FROM alert_target_destinations d WHERE d.id=${ruleId}||'-target') THEN 1
 WHEN EXISTS(SELECT 1 FROM alert_rules r WHERE r.destination=${ruleId}||'-target') THEN 1
 WHEN EXISTS(SELECT 1 FROM alert_snoozes s WHERE s.scope='rule' AND s.target=${ruleId}) THEN 1
 WHEN EXISTS(SELECT 1 FROM spool_team_snoozes s WHERE s.scope='rule' AND s.target=${ruleId}) THEN 1
 WHEN EXISTS(SELECT 1 FROM alert_scheduler s WHERE s.last_spike_rule=${ruleId}) THEN 1
 WHEN EXISTS(SELECT 1 FROM alerts a WHERE a.kind IN ('metric','spike') AND json_extract(a.payload,'$.rule.id')=${ruleId}) THEN 1
 WHEN EXISTS(SELECT 1 FROM audit a WHERE a.kind LIKE 'alert_%'
   AND CASE WHEN json_valid(a.detail) THEN json_extract(a.detail,'$.rule') END=${ruleId}) THEN 1
 ELSE 0 END`;
