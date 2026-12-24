import type { TrustedTransport } from '../../modules/integrations/core/types';
import type { MailSend, MailSent } from './mail-send';
// The kinds admission and spike evaluation write; archive validation reads the same list.
export const alertKinds = ['new_issue', 'regression', 'reactivation', 'spike', 'metric'] as const;
export type AlertKind = typeof alertKinds[number];
export type AlertEnvironment = {
 DB: D1Database; ALERT_DESTINATIONS?: string; ALERT_PUBLIC_ORIGIN?: string;
 ALERT_DESTINATION_HASH_KEY?: string; INTEGRATION_EGRESS?: TrustedTransport;
 SLACK_TIMEOUT_MS?: string; SENDGRID_EVENT_PUBLIC_KEY?: string; ALERT_EVENT_PROVENANCE?: string;
 MAIL_PROVIDER?: string; MAIL_RECIPIENTS?: string; MAIL_FROM?: string; MAIL_API_KEY?: string; MAIL_ACCOUNT_ID?: string; MAIL_RELAY_URL?: string;
 AUTH_LOCAL?: string; AUTH_ORIGIN?: string; RER_DEMO?: string;
};
export type Rule = { id:string; project:string; revision:number; name:string; enabled:number;
 channel:'mail'|'webhook'; destination:string; kinds:string; window_ms:number; threshold:number; created:number; updated:number; config:string };
export type Intent = { id:string; project:string; alert_id:string; rule_id:string; rule_revision:number;
 channel:'mail'|'webhook'; destination:string; body:string; event:string; created:number; state:string; code:string|null; expanded:number };
export const statement = (db:D1Database, sql:string, ...args:(string|number|null)[]) => db.prepare(sql).bind(...args);
export const namespace = (project:string) => `spool.${project}`;
export const configSql="COALESCE((SELECT config FROM alert_rule_configs cfg WHERE cfg.rule_id=r.id),'{\"metric\":\"count\",\"filters\":{},\"tagKeys\":[]}')";
export const holdable=`(i.expanded=0 AND i.state IN ('pending','blocked') OR EXISTS(SELECT 1 FROM alert_mail_jobs j WHERE j.id=i.id AND j.state='queued') OR EXISTS(SELECT 1 FROM integration_deliveries d WHERE d.namespace='spool.'||i.project AND d.id=i.id AND d.state='queued'))`;
/** Projects whose alerts a snooze or quiet hours may hold; ?1 is the time. */
export const heldProjects=`SELECT project FROM alert_snoozes WHERE historical=0 AND resumed_at IS NULL AND until>?1
 UNION SELECT project FROM alert_digest_settings WHERE quiet_start IS NOT NULL
 UNION SELECT t.project FROM spool_team_snoozes z JOIN spool_project_teams t ON t.organization=z.organization AND t.team=z.team WHERE z.historical=0 AND z.resumed_at IS NULL AND z.until>?1`;
/** An intent `i` of such a project that the hold stage has yet to look at. */
export const holdPending=`(i.state<>'snoozed' AND ${holdable}
  OR i.state IN ('pending','blocked','queued') AND i.code IS NOT 'retention_removed'
   AND EXISTS(SELECT 1 FROM alert_suppressed x WHERE x.delivery_id=i.id AND x.project=i.project AND x.released_at IS NULL))`;

// Quiet hours last at most 23 hours. An alert held for longer was kept by an earlier
// version, or by a snooze, and stays listed until someone releases it.
export const quietRelease=25*3600000;

export type QueuedAlertMail = Pick<Intent, 'id' | 'project' | 'rule_id' | 'rule_revision' | 'destination' | 'channel'> & {
 message: string; destination_hash: string; attempts: number; max_attempts: number; retry_delays: string; standing: number;
 first_try: number | null; unconfirmed: number; asked: number; since: number;
};
export type PendingAlertIntent = Intent & {unresolved_mail:number};
export type MailIntent = Intent & {channel:'mail'};
export type MailExpansionIntent = PendingAlertIntent & MailIntent;
export type ProjectExpansion = {changed:boolean;mail:boolean;webhook:boolean;complete:boolean;calls:number};
/** The D1 calls a delivery took, and whether it left a mail that has to go through the agent door. */
export type MailDelivery = {calls:number;asks:boolean};
export type MailDeliveryWork = {
 sendMail(items: MailSend[], time: number, started: number): Promise<MailSent[]>;
};
export type ImmediateAlertWork = MailDeliveryWork & {
 expandAdmittedMail(intents: MailIntent[]): Promise<void>;
};
export type ScheduledAlertWork = MailDeliveryWork & {
 spikes(time: number, lastRule: string, allowance: number): Promise<{changed:boolean;calls:number}>;
 expandMail(project: string, intents: MailExpansionIntent[], time: number, allowance: number, advance: boolean): Promise<ProjectExpansion>;
 /** With `ask`, the run has room to take one mail through the agent door. */
 deliverMail(time: number, allowance: number, ask: boolean): Promise<MailDelivery>;
};
