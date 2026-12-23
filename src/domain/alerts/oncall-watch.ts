import { ruleMatches } from './admission';
import { eligibleEvent, userKey } from './filters';
import { oncallRange } from './oncall';
import { configSql } from './types';

// SQL shared by the minute probe and the stages it starts.

// An error is open from its first capture, or from its return, until it is resolved or ignored. The latest closing
// names what follows it, so every rule and alert of one open error shares one page and a return gets a new one.
export const closing=(project:string,issue:string,column='id')=>`(SELECT c.${column} FROM issue_activity c WHERE c.project=${project} AND c.issue=${issue}
 AND c.kind='state' AND json_extract(c.detail,'$.state') IN ('resolved','suppressed') ORDER BY c.created DESC,c.id DESC LIMIT 1)`;

// Pages stay `expanded=2` until they are settled, so the index on (project,expanded) finds only open ones.
export const watchedSql=`(SELECT * FROM slack_destinations WHERE ${oncallRange('id')}) o CROSS JOIN alert_intents i ON i.project=o.project AND i.expanded=2 AND i.destination=o.id`;
export const overSql=`COALESCE(${closing('i.project',"json_extract(i.body,'$.key')")},'first')<>json_extract(i.body,'$.generation')`;
export const attempted=`EXISTS(SELECT 1 FROM integration_attempts t WHERE t.namespace='spool.'||i.project AND t.delivery_id=i.id)`;
/** Pages the owner should hear about: refused, unanswered for a minute, or not offered within ten. */
export const untoldSql=(now:string)=>`i.state NOT IN ('snoozed','cancelled') AND (d.state='rejected' OR d.state='queued' AND (d.attempts=0 AND d.created_at<=${now}-600000
  OR EXISTS(SELECT 1 FROM integration_attempts t WHERE t.namespace=d.namespace AND t.delivery_id=d.id AND t.started_at<=${now}-60000)))
 AND EXISTS(SELECT 1 FROM alert_rules r WHERE r.id=i.rule_id AND r.revision=i.rule_revision AND r.enabled=1)
 AND NOT EXISTS(SELECT 1 FROM alert_scheduled_mail m WHERE m.project=i.project AND m.kind='oncall' AND m.scope='personal' AND m.period=json_extract(i.body,'$.key')||'.'||json_extract(i.body,'$.generation'))`;
export const pagesDue=(now:string)=>`EXISTS(SELECT 1 FROM ${watchedSql} LEFT JOIN integration_deliveries d ON d.namespace='spool.'||i.project AND d.id=i.id
 WHERE d.state='uncertain' OR (${untoldSql(now)}) OR ${overSql})`;

/** Different people an issue's captures name, over at most its latest 5000 captures in the range. */
export const hitPeople=(project:string,issue:string,from:string,to:string,filter='1')=>`SELECT COUNT(DISTINCT person) FROM (SELECT ${userKey} person FROM events e
 LEFT JOIN event_identities x ON x.project=e.project AND x.event=e.id AND x.occurrence=e.occurrence
 WHERE e.project=${project} AND e.issue=${issue} AND e.received>=${from} AND e.received<${to} AND ${eligibleEvent()} AND ${filter} ORDER BY e.received DESC LIMIT 5000)`;
export const minUsers=`json_extract(${configSql},'$.minUsers')`;
export const peopleDue=(now:string)=>`EXISTS(SELECT 1 FROM alert_rules r WHERE r.enabled=1 AND ${minUsers} IS NOT NULL AND EXISTS(SELECT 1 FROM events e WHERE e.project=r.project AND e.received>=${now}-600000))`;
// An error already past the number when the rule was saved is not news to it; it pages when it returns.
export const peopleCandidates=`WITH live AS MATERIALIZED (
  SELECT DISTINCT r.id rule,e.issue FROM alert_rules r JOIN events e ON e.project=r.project AND e.received>=?1-600000 WHERE r.enabled=1 AND ${minUsers} IS NOT NULL
 ), opened AS MATERIALIZED (
  SELECT live.rule,live.issue,COALESCE(${closing('r.project','live.issue','created')},0) since FROM live JOIN alert_rules r ON r.id=live.rule
   JOIN issues i ON i.project=r.project AND i.id=live.issue AND i.state NOT IN ('resolved','suppressed')
 ), candidate AS (
  SELECT opened.*,(SELECT a.id FROM alerts a WHERE a.project=r.project AND a.issue=opened.issue AND a.created>=opened.since AND a.payload IS NOT NULL
    AND a.kind<>'spike' AND a.kind IN (SELECT value FROM json_each(r.kinds)) ORDER BY a.created DESC,a.id LIMIT 1) alert FROM opened JOIN alert_rules r ON r.id=opened.rule
 ) SELECT candidate.rule,candidate.alert FROM candidate JOIN alert_rules r ON r.id=candidate.rule WHERE candidate.alert IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM alerts a JOIN alert_intents p ON p.alert_id=a.id AND p.rule_id=r.id WHERE a.project=r.project AND a.issue=candidate.issue AND a.created>=candidate.since AND a.kind<>'spike' AND NOT (p.state='cancelled' AND p.code IS 'rule_revised'))
  AND (${hitPeople('r.project','candidate.issue','MAX(candidate.since,?1-86400000)','?1+1',ruleMatches('e'))})>=${minUsers}
  AND (${hitPeople('r.project','candidate.issue','MAX(candidate.since,r.updated-86400000)','r.updated',ruleMatches('e'))})<${minUsers}
 ORDER BY candidate.rule,candidate.issue LIMIT 5`;
