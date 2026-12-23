import { activeOwnerEmail, ownerMailbox } from '../alerts/owner-mailbox';
import { oncallRange } from '../alerts/oncall';
import { stillWanted } from '../alerts/undelivered';

const named = (project: string) => `(EXISTS(SELECT 1 FROM follow_up_settings c WHERE c.project=${project} AND c.destination IS NOT NULL)
 OR EXISTS(SELECT 1 FROM spool_follow_up_alternates m WHERE m.project=${project}))`;
// A channel the project already alerts through. An agent's rule may send its own alerts only, and Oncall takes pages, not notices.
const alertChannel = (project: string) => `w.project=${project} AND w.enabled=1 AND w.channel='webhook' AND NOT (${oncallRange('w.destination')})
 AND NOT EXISTS(SELECT 1 FROM spool_agent_custody u WHERE u.kind='alert' AND u.id=w.id AND u.project=w.project)`;

/** Notice `n` still goes where the project wants it: to its named alternate or, while it names none, to the
 * installation owner and to a channel the project already alerts through. */
export const currentRoute = (n: string) => `(EXISTS(SELECT 1 FROM follow_up_settings c WHERE c.project=${n}.project AND c.destination=${n}.destination AND c.channel=${n}.channel AND NOT EXISTS(SELECT 1 FROM spool_follow_up_alternates m WHERE m.project=c.project))
 OR EXISTS(SELECT 1 FROM spool_follow_up_alternates m WHERE m.project=${n}.project AND ${n}.destination='member:'||m.member AND ${n}.channel='mail')
 OR NOT ${named(`${n}.project`)} AND (${n}.destination='${ownerMailbox}' AND ${n}.channel='mail'
  OR ${n}.channel='webhook' AND EXISTS(SELECT 1 FROM alert_rules w WHERE ${alertChannel(`${n}.project`)} AND w.destination=${n}.destination)))`;

// Only what ended within the day before the bound time: an upgrade sends no notices for old failures.
const ended = `a.source='alert' AND a.historical=0 AND a.state IN ('uncertain','blocked','failed') AND a.updated>?1-86400000`;
/** A project that names no alternate may have a failed delivery to tell the owner about. */
export const unnamedFailure = `EXISTS(SELECT 1 FROM follow_up_attention a WHERE ${ended} AND NOT ${named('a.project')})`;

// One alert can fail on several ways to several people. It is one piece of news for each place it is told.
const onceAnAlert = (channel: string) => `NOT EXISTS(SELECT 1 FROM alert_history o JOIN follow_up_attention b ON b.project=o.project AND b.source='alert' AND b.source_id=o.id
 JOIN follow_up_notices n ON n.attention=b.id AND n.channel='${channel}' WHERE o.alert_id=h.alert_id AND o.project=h.project) GROUP BY h.project,h.alert_id`;
const failed = (join: string, where: string) => `FROM follow_up_attention a JOIN alert_history h ON h.id=a.source_id AND h.project=a.project AND h.state IN ('uncertain','blocked','rejected')
 JOIN alerts l ON l.id=h.alert_id LEFT JOIN issues i ON i.id=l.issue AND i.project=l.project ${join}
 WHERE ${ended} AND h.updated>?1-86400000 AND NOT ${named('a.project')} AND ${stillWanted} AND ${where}`;
/** Failed alerts, each by one delivery `h`, that the installation owner has not heard of: not by the alert's own mail,
 * and not by the mail about a page that nobody has taken (`expanded=2`, see oncall-pages.server.ts). */
export const ownerRoute = failed('', `${activeOwnerEmail} IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM alert_mail_jobs j,json_each(j.message,'$.to') t WHERE j.id=h.id AND lower(t.value)=lower(${activeOwnerEmail}))
 AND NOT EXISTS(SELECT 1 FROM alert_intents p WHERE p.alert_id=h.alert_id AND p.project=h.project AND ${oncallRange('p.destination')}
  AND (p.id=h.id AND p.expanded=2 OR EXISTS(SELECT 1 FROM alert_scheduled_mail m WHERE m.project=p.project AND m.kind='oncall' AND m.period=json_extract(p.body,'$.key')||'.'||json_extract(p.body,'$.generation'))))
 AND ${onceAnAlert('mail')}`);
/** Failed alerts, each by one delivery `h`, with one rule `r` whose channel has not had this alert. */
export const channelRoute = failed(`JOIN alert_rules r ON r.id=(SELECT w.id FROM alert_rules w WHERE ${alertChannel('h.project')} AND w.destination<>h.destination
  AND NOT EXISTS(SELECT 1 FROM alert_history o WHERE o.alert_id=h.alert_id AND o.project=h.project AND o.destination=w.destination AND o.state='accepted') ORDER BY w.created,w.id LIMIT 1)`,
 onceAnAlert('webhook'));
