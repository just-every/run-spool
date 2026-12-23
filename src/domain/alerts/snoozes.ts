import branding from '../../branding.json';
import { holdable, quietRelease, statement as s,type AlertEnvironment } from './types';
import { localDate } from './calendar';
import { alertServiceBatch } from './service-batch';
export async function expireSnoozes(env:AlertEnvironment,time:number){
 const rows=(await s(env.DB,'SELECT * FROM alert_snoozes WHERE historical=0 AND resumed_at IS NULL AND until<=?',time).all<any>()).results;
 for(const row of rows){
  const count=await s(env.DB,'SELECT COUNT(*) n FROM alert_suppressed WHERE snooze_id=?',row.id).first<any>();
  await alertServiceBatch(env,row.project,[
   s(env.DB,`INSERT INTO alert_scheduled_mail(id,project,kind,scope,period,body,created,updated)
    SELECT ?,project,'resumption','personal',id,?,?,? FROM alert_snoozes WHERE id=? AND resumed_at IS NULL AND historical=0
    ON CONFLICT(project,kind,scope,period) DO NOTHING`,'resume-'+row.id,`${branding.name} snooze expired. ${row.scope}: ${row.target}. Held alerts: ${count?.n??0}. Capture continued. Inspect Alerts → Digests and snoozes and Needs attention; held deliveries remain listed until explicitly released.`,time,time,row.id),
   s(env.DB,'UPDATE alert_snoozes SET resumed_at=? WHERE id=? AND resumed_at IS NULL AND historical=0',time,row.id),
  ]);
 }
 const teamRows=(await s(env.DB,'SELECT * FROM spool_team_snoozes WHERE historical=0 AND resumed_at IS NULL AND until<=?',time).all<any>()).results;
 for(const row of teamRows){
  const project=(await s(env.DB,'SELECT project FROM spool_project_teams WHERE organization=? AND team=? ORDER BY project LIMIT 1',row.organization,row.team).first<{project:string}>())?.project;
  if(!project)continue;
  const count=await s(env.DB,'SELECT COUNT(*) n FROM alert_suppressed WHERE snooze_id=? AND released_at IS NULL',row.id).first<any>();
  await alertServiceBatch(env,project,[
   s(env.DB,`INSERT INTO spool_team_mail(id,organization,team,member,kind,period,body,created,updated,projects,member_version)
    SELECT ?,z.organization,z.team,z.creator,'resumption',z.id,?,?,?,
     (SELECT json_group_array(project) FROM spool_project_teams t WHERE t.organization=z.organization AND t.team=z.team),m.version
    FROM spool_team_snoozes z JOIN spool_members m ON m.id=z.creator WHERE z.id=? AND z.resumed_at IS NULL AND z.historical=0
    ON CONFLICT(organization,team,member,kind,period) DO NOTHING`,'team-resume-'+row.id,`${branding.name} team snooze expired. ${row.scope}: ${row.target}. Held alerts: ${count?.n??0}. Capture continued. Inspect team controls and Needs attention; held deliveries remain listed until explicitly released.`,time,time,row.id),
   s(env.DB,'UPDATE spool_team_snoozes SET resumed_at=? WHERE id=? AND resumed_at IS NULL AND historical=0',time,row.id),
  ]);
 }
}
// The admission transaction records explicit snoozes. This also holds work
// waiting on configuration, and quiet hours are evaluated before expansion.
export function quietActive(c:any,time:number){const {hour}=localDate(time,c.timezone);return c.quiet_start!==null&&(c.quiet_start<c.quiet_end?hour>=c.quiet_start&&hour<c.quiet_end:hour>=c.quiet_start||hour<c.quiet_end)}
/** Puts a project's held alerts back in the queue, except those an active snooze still covers.
 * `quietSince` keeps it to alerts that quiet hours held after that time. */
export function releaseHeld(db:D1Database,project:string,time:number,quietSince?:number):D1PreparedStatement[]{
 const held=`SELECT delivery_id FROM alert_suppressed WHERE project=?1 AND released_at IS NULL${quietSince===undefined?'':" AND reason='quiet_hours' AND created>?3"}`,bound=quietSince===undefined?[project,time]:[project,time,quietSince];
 return [
  s(db,`UPDATE alert_intents SET state='pending',code=NULL WHERE project=?1 AND state='snoozed' AND id IN(${held}) AND NOT EXISTS(SELECT 1 FROM alert_snoozes z JOIN alerts a ON a.id=alert_intents.alert_id WHERE z.project=?1 AND z.historical=0 AND z.resumed_at IS NULL AND z.until>?2 AND (z.scope='project' OR z.scope='issue' AND z.target=a.issue OR z.scope='rule' AND z.target=alert_intents.rule_id))
   AND NOT EXISTS(SELECT 1 FROM spool_team_snoozes z JOIN spool_project_teams t ON t.organization=z.organization AND t.team=z.team JOIN alerts a ON a.id=alert_intents.alert_id WHERE t.project=alert_intents.project AND z.historical=0 AND z.resumed_at IS NULL AND z.until>?2 AND (z.scope='team' OR z.scope='issue' AND z.target=a.issue OR z.scope='rule' AND z.target=alert_intents.rule_id))`,...bound),
  s(db,`UPDATE alert_suppressed SET released_at=?2 WHERE delivery_id IN(${held}) AND delivery_id IN(SELECT id FROM alert_intents WHERE project=?1 AND state<>'snoozed')`,...bound),
 ];
}
/** Sends on what quiet hours held once they are over, or were turned off. `more` stops a run that has no room left. */
export async function releaseQuietHours(env:AlertEnvironment,time:number,more=()=>true){
 const since=time-quietRelease;let released=false;
 const projects=(await s(env.DB,`SELECT DISTINCT x.project,g.timezone,g.quiet_start,g.quiet_end FROM alert_suppressed x LEFT JOIN alert_digest_settings g ON g.project=x.project WHERE x.released_at IS NULL AND x.reason='quiet_hours' AND x.created>? ORDER BY x.project`,since).all<any>()).results;
 for(const {project,...quiet} of projects){
  if(quiet.timezone&&quietActive(quiet,time))continue;
  if(!more())break;
  await alertServiceBatch(env,project,releaseHeld(env.DB,project,time,since));released=true;
 }
 return released;
}
export async function holdAlerts(env:AlertEnvironment,time:number){
 const projects=(await s(env.DB,`SELECT DISTINCT project FROM alert_snoozes WHERE historical=0 AND resumed_at IS NULL AND until>? UNION SELECT project FROM alert_digest_settings WHERE quiet_start IS NOT NULL
  UNION SELECT t.project FROM spool_team_snoozes z JOIN spool_project_teams t ON t.organization=z.organization AND t.team=z.team WHERE z.historical=0 AND z.resumed_at IS NULL AND z.until>?`,time,time).all<any>()).results;
 for(const {project} of projects){
  const quiet=await s(env.DB,'SELECT timezone,quiet_start,quiet_end FROM alert_digest_settings WHERE project=?',project).first();
  await alertServiceBatch(env,project,[
   s(env.DB,`INSERT INTO alert_suppressed(delivery_id,project,snooze_id,reason,created)
    SELECT i.id,i.project,z.id,'snooze',? FROM alert_intents i JOIN alerts a ON a.id=i.alert_id JOIN alert_snoozes z ON z.project=i.project AND z.historical=0 AND z.resumed_at IS NULL AND z.until>?
     AND (z.scope='project' OR z.scope='issue' AND z.target=a.issue OR z.scope='rule' AND z.target=i.rule_id)
    WHERE i.project=? AND i.state<>'snoozed' AND ${holdable}
    ON CONFLICT(delivery_id) DO UPDATE SET released_at=NULL,snooze_id=excluded.snooze_id,reason='snooze'`,time,time,project),
   s(env.DB,`INSERT INTO alert_suppressed(delivery_id,project,snooze_id,reason,created)
    SELECT i.id,i.project,z.id,'team_snooze',? FROM alert_intents i JOIN alerts a ON a.id=i.alert_id
    JOIN spool_project_teams t ON t.project=i.project JOIN spool_team_snoozes z ON z.organization=t.organization AND z.team=t.team
    WHERE i.project=? AND i.state<>'snoozed' AND ${holdable} AND z.historical=0 AND z.resumed_at IS NULL AND z.until>?
     AND (z.scope='team' OR z.scope='issue' AND z.target=a.issue OR z.scope='rule' AND z.target=i.rule_id)
    ON CONFLICT(delivery_id) DO UPDATE SET released_at=NULL,snooze_id=excluded.snooze_id,reason='team_snooze'`,time,project,time),
   s(env.DB,`UPDATE alert_intents SET state='snoozed',code='snooze' WHERE state IN ('pending','blocked','queued','snoozed') AND code IS NOT 'retention_removed' AND project=? AND id IN(SELECT delivery_id FROM alert_suppressed WHERE project=? AND released_at IS NULL)`,project,project),
   ...(quiet&&quietActive(quiet,time)?[
    s(env.DB,`INSERT INTO alert_suppressed(delivery_id,project,reason,created) SELECT i.id,i.project,'quiet_hours',? FROM alert_intents i WHERE i.project=? AND i.state<>'snoozed' AND ${holdable}
     ON CONFLICT(delivery_id) DO UPDATE SET released_at=NULL,snooze_id=NULL,reason='quiet_hours',created=excluded.created`,time,project),
    s(env.DB,`UPDATE alert_intents SET state='snoozed',code='quiet_hours' WHERE state IN ('pending','blocked','queued','snoozed') AND code IS NOT 'retention_removed' AND project=? AND id IN(SELECT delivery_id FROM alert_suppressed WHERE project=? AND reason='quiet_hours' AND released_at IS NULL)`,project,project),
   ]:[]),
  ]);
 }
}
