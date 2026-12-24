import { auditCommit, auditContextStatements } from '../audit/context';
import { auditLabels, serviceBinding, subjectBinding } from '../audit/identity';
import { s, type Environment } from './types';
import { whenChanged } from '../work-gates';
import type { Room } from '../scheduled/calls';
type Candidate={project:string;source:'alert'|'deployment'|'fix';source_id:string;due:number;state:string;reason:string};

// Each item names two authorities of its own; D1 takes a batch of this many without trouble.
const remembered=50;
/** Writes the new items with a permanent audit fact each, for two database calls a batch. A later batch needs `room` for
 * itself, the updates below and the notices; what is left out is found again by the next minute's scan. */
async function remember(env:Environment,rows:Candidate[],time:number,room:Room) {
 for(let from=0;from<rows.length&&(!from||room(7));from+=remembered){
  const page=rows.slice(from,from+remembered);
  const [actor,...labels]=await auditLabels(env.DB,[serviceBinding('alerts'),...page.flatMap(row=>[
   subjectBinding('run',JSON.stringify([row.project,row.source,row.source_id]),row.project),subjectBinding('project',row.project,row.project)])]);
  await env.DB.batch(page.flatMap((row,k)=>{
   const [open,close]=auditContextStatements(env.DB,{actor:{kind:'service',label:actor},action:'automation.follow_up',subject:{kind:'run',label:labels[2*k]},projectLabel:labels[2*k+1]});
   // The uniqueness constraint arbitrates overlapping ticks. The winning insert
   // commits exactly one permanent fact in this same transaction.
   return [open,s(env.DB,`INSERT INTO follow_up_attention(id,project,source,source_id,due,state,reason,created,updated)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(project,source,source_id) DO NOTHING`,crypto.randomUUID(),row.project,row.source,row.source_id,row.due,row.state,row.reason,time,time),
    auditCommit(env.DB,'changes()=1'),close];
  }));
 }
}

/** One installation-wide scan, independent of the alert dispatch cursor. */
export async function scanFollowUp(env:Environment,time:number,room:Room=()=>true) {
 if(!Number.isSafeInteger(time)||time<0)throw new Error('Invalid follow-up time');
 const [,,main,additional,teams]=await env.DB.batch<Candidate>([
  s(env.DB,`UPDATE follow_up_attention SET state='canceled',reason='successful_capture_not_loss',updated=?,revision=revision+1
   WHERE id IN (SELECT id FROM follow_up_legacy_loss)`,time),
  // Expired provider boundaries stay uncertain. Candidate reads see the repair in this transaction.
  s(env.DB,"UPDATE follow_up_fix_steps SET state='uncertain',finished=? WHERE state='running' AND due<=?",time,time),
  s(env.DB,`SELECT * FROM (
  SELECT project,'alert' source,source_id,due,state,reason FROM follow_up_alert_work
   WHERE ready=1 AND ready_at<=?
  UNION ALL
  SELECT n.project,'deployment',n.deployment,r.deadline,
   CASE WHEN n.state='uncertain' THEN 'uncertain' WHEN n.state='blocked' THEN 'blocked' WHEN n.state='rejected' THEN 'failed' ELSE 'overdue' END,
   CASE WHEN n.state IN ('uncertain','blocked','rejected') THEN 'deadline_notice_'||n.state ELSE 'deployment_overdue' END
  FROM deployment_notices n JOIN deployment_runs r ON r.project=n.project AND r.id=n.deployment
  WHERE r.historical=0 AND r.deadline<=? AND (n.state IN ('blocked','uncertain','rejected','pending') OR
   (SELECT state FROM deployment_steps WHERE project=r.project AND deployment=r.id ORDER BY sequence DESC LIMIT 1)='timed_out')
  UNION ALL
  SELECT l.project,'fix',l.workflow,l.until,'uncertain','step_lease_expired' FROM fix_leases l WHERE l.until<=?
  UNION ALL
  SELECT f.project,'fix',f.workflow,f.due,CASE WHEN f.state='uncertain' THEN 'uncertain' ELSE 'failed' END,'provider_'||f.state
   FROM follow_up_fix_steps f WHERE f.state IN ('uncertain','rejected')
  ) candidate WHERE NOT EXISTS(SELECT 1 FROM follow_up_attention a WHERE a.project=candidate.project AND a.source=candidate.source AND a.source_id=candidate.source_id)
  ORDER BY due,project,source,source_id`,time,time,time),
  s(env.DB,`SELECT * FROM (
  SELECT z.project,'alert' source,'snooze:'||z.id source_id,z.until due,'overdue' state,'snooze_expired_backlog' reason
  FROM alert_snoozes z JOIN (SELECT DISTINCT snooze_id FROM alert_suppressed INDEXED BY alert_suppressed_active_snooze WHERE released_at IS NULL) x ON x.snooze_id=z.id
  WHERE z.historical=0 AND z.until<=?
  UNION ALL
  SELECT x.project,'alert','held:'||x.delivery_id,x.created,'overdue','held_alert_backlog'
  FROM alert_suppressed x JOIN alert_history h ON h.id=x.delivery_id WHERE x.released_at IS NULL AND h.historical=0
  UNION ALL
  SELECT m.project,'alert','scheduled:'||m.id,m.created,'failed',COALESCE(m.code,'scheduled_mail_failed') FROM alert_scheduled_mail m WHERE m.historical=0 AND m.state IN ('blocked','rejected','uncertain')
 ) candidate WHERE NOT EXISTS(SELECT 1 FROM follow_up_attention a WHERE a.project=candidate.project AND a.source=candidate.source AND a.source_id=candidate.source_id)
`,time),
 // D1 bounds compound SELECT terms. Keep the existing project sources and
 // these two team sources in separate reads, retaining the complete scan.
  s(env.DB,`SELECT * FROM (
  SELECT t.project,'alert' source,'team-mail:'||m.id source_id,m.created due,'failed' state,COALESCE(m.code,'team_mail_failed') reason
   FROM spool_team_mail m JOIN spool_project_teams t ON t.organization=m.organization AND t.team=m.team
   WHERE m.historical=0 AND m.state IN ('blocked','rejected','uncertain')
    AND t.project=(SELECT project FROM spool_project_teams WHERE organization=m.organization AND team=m.team ORDER BY project LIMIT 1)
  UNION ALL
  SELECT a.project,'alert','alternate:'||a.member,a.updated,'blocked','alternate_member_unavailable'
   FROM spool_follow_up_alternates a JOIN spool_members m ON m.id=a.member LEFT JOIN oa_operators o ON o.id=m.operator_id
   WHERE m.state<>'active' OR o.status IS NOT 'active' OR
    (o.role<>'owner' AND m.role<>'admin' AND NOT (m.role='member' AND EXISTS(
     SELECT 1 FROM spool_project_grants g WHERE g.member=m.id AND g.project=a.project AND g.role IN ('maintainer','member'))))
 ) candidate WHERE NOT EXISTS(SELECT 1 FROM follow_up_attention a WHERE a.project=candidate.project AND a.source=candidate.source AND a.source_id=candidate.source_id)
`),
 ]);
 // Do not bound this scan to the first N failures: durable failures would starve
 // every later source forever. Existing project/workflow admission bounds work.
 const found=new Map([...main.results,...additional.results,...teams.results].reverse().map(row=>[JSON.stringify([row.project,row.source,row.source_id]),row]));
 await remember(env,[...found.values()].reverse(),time,room);
 // Reuses the same durable attention identity after an authorized attempt.
 // In particular a queued resend which loses its answer becomes uncertain;
 // it must not sit behind a misleading "queued" label forever.
 await env.DB.batch([
  s(env.DB,`UPDATE follow_up_attention SET state=(SELECT CASE h.state WHEN 'uncertain' THEN 'uncertain' WHEN 'blocked' THEN 'blocked' WHEN 'rejected' THEN 'failed' WHEN 'cancelled' THEN 'canceled' WHEN 'accepted' THEN 'completed' ELSE 'queued' END FROM alert_history h WHERE h.id=source_id),updated=?,revision=revision+1
  WHERE source='alert' AND historical=0 AND state='queued' AND EXISTS(SELECT 1 FROM alert_history h WHERE h.id=source_id AND h.state NOT IN ('pending','queued','sending','retrying'))`,time),
  s(env.DB,`UPDATE follow_up_attention SET state='uncertain',reason='provider_uncertain',updated=?,revision=revision+1
  WHERE source='fix' AND historical=0 AND state<>'uncertain' AND (EXISTS(SELECT 1 FROM follow_up_fix_steps f WHERE f.workflow=source_id AND f.state='uncertain')
   OR EXISTS(SELECT 1 FROM fix_leases l WHERE l.workflow=source_id AND l.until<=?))`,time,time),
  s(env.DB,`UPDATE follow_up_attention SET state=(SELECT CASE n.state WHEN 'uncertain' THEN 'uncertain' WHEN 'blocked' THEN 'blocked' WHEN 'rejected' THEN 'failed' ELSE 'overdue' END FROM deployment_notices n WHERE n.project=follow_up_attention.project AND n.deployment=source_id),updated=?,revision=revision+1
  WHERE source='deployment' AND historical=0 AND state='queued' AND EXISTS(SELECT 1 FROM deployment_notices n WHERE n.project=follow_up_attention.project AND n.deployment=source_id AND n.state<>'pending')`,time),
  s(env.DB,`UPDATE follow_up_attention SET state='completed',updated=?,revision=revision+1 WHERE source='alert' AND state='blocked' AND source_id LIKE 'alternate:%'
  AND NOT EXISTS(SELECT 1 FROM spool_follow_up_alternates x WHERE x.project=follow_up_attention.project AND x.member=substr(source_id,11) AND substr(source_id,1,10)='alternate:')`,time),
 ]);
 await closeFollowUp(env,time);
}

/** Closes open items whose source finished. These sweeps read every open item, so they run when an item, issue,
 * delivery, suppression or step changed (and at least hourly); the minute probe runs them alone when only that is due. */
export async function closeFollowUp(env:Environment,time:number) {
 await whenChanged(env.DB,'follow_up_close',time,[
  // An overdue send that ended without arriving is no longer merely late.
  s(env.DB,`UPDATE follow_up_attention SET (state,reason)=(SELECT CASE h.state WHEN 'rejected' THEN 'failed' ELSE h.state END,COALESCE(h.code,'delivery_failed') FROM alert_history h WHERE h.id=source_id),updated=?,revision=revision+1
  WHERE source='alert' AND historical=0 AND state='overdue' AND reason='send_overdue'
  AND EXISTS(SELECT 1 FROM alert_history h WHERE h.id=source_id AND h.project=follow_up_attention.project AND h.state IN ('uncertain','blocked','rejected'))`,time),
  s(env.DB,`UPDATE follow_up_attention SET state='completed',updated=?,revision=revision+1 WHERE source='alert' AND state<>'completed'
  AND (source_id LIKE 'held:%' OR source_id LIKE 'snooze:%') AND (
  (source_id LIKE 'held:%' AND EXISTS(SELECT 1 FROM alert_suppressed x WHERE x.delivery_id=substr(source_id,6) AND substr(source_id,1,5)='held:' AND x.released_at IS NOT NULL)) OR
  (source_id LIKE 'snooze:%' AND EXISTS(SELECT 1 FROM alert_snoozes z WHERE z.id=substr(source_id,8) AND substr(source_id,1,7)='snooze:' AND NOT EXISTS(SELECT 1 FROM alert_suppressed x WHERE x.snooze_id=z.id AND x.released_at IS NULL)))
 )`,time),
 // Source completion closes work without fabricating delivery of an uncertain
 // effect. An uncertain transport is closed only by an explicit owner decision.
  s(env.DB,`UPDATE follow_up_attention SET state='completed',updated=?,revision=revision+1 WHERE historical=0 AND state NOT IN ('completed','canceled','uncertain') AND (
  (source='alert' AND source_id LIKE 'suppression:%' AND EXISTS(SELECT 1 FROM issue_suppressions z JOIN issues i ON i.id=z.issue AND i.project=z.project WHERE z.id=substr(source_id,13) AND substr(source_id,1,12)='suppression:' AND z.project=follow_up_attention.project AND i.state<>'open')) OR
  (source='alert' AND source_id LIKE 'feed:%' AND EXISTS(SELECT 1 FROM alerts a JOIN issues i ON i.id=a.issue WHERE a.id=substr(source_id,6) AND substr(source_id,1,5)='feed:' AND i.state<>'open')) OR
  (source='alert' AND EXISTS(SELECT 1 FROM alert_history h JOIN alerts a ON a.id=h.alert_id LEFT JOIN issues i ON i.id=a.issue WHERE h.id=source_id AND h.project=follow_up_attention.project AND (h.state='cancelled' OR (h.state='accepted' AND (reason<>'unacknowledged' OR i.state<>'open'))))) OR
  (source='deployment' AND (SELECT state FROM deployment_steps WHERE project=follow_up_attention.project AND deployment=source_id ORDER BY sequence DESC LIMIT 1) IN ('succeeded','failed','rolled_back'))
 )`,time),
 ]);
}
