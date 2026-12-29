-- Install with standing dispatch and answers drained, BEFORE retiring any
-- more request details. The last INSERT imports existing jobs atomically.
-- Reapply after interruption. Check the gate and review approval_unavailable
-- before subsequent cleanup. Roll back code and data together while stopped.
-- One outstanding question per native send. Only this short-lived join is
-- private to the installation. Its answer belongs on the existing queue.
CREATE TABLE IF NOT EXISTS spool_standing_requests (
 project TEXT NOT NULL REFERENCES projects(id),
 tool TEXT NOT NULL, delivery TEXT NOT NULL, attempt INTEGER NOT NULL,
 approval TEXT UNIQUE, expires INTEGER, ended TEXT,
 PRIMARY KEY(tool,delivery)
);
-- A pending row whose details disappeared is due for inspection on the
-- very next visit, even before its original deadline.
CREATE INDEX IF NOT EXISTS spool_standing_deadline ON spool_standing_requests(iif(ended IS NULL,coalesce(expires,0),0));

-- The number advances only on a provider claim. A wake, a pause and a new
-- policy can all move next_at without making this a different attempt.
CREATE VIEW IF NOT EXISTS spool_standing_queue AS
 SELECT 'spool.workers.alert_mail' tool,project,id,attempts+1 attempt,code FROM alert_mail_jobs WHERE state='queued'
 UNION ALL
 SELECT 'spool.workers.alert_webhook',i.project,i.id,d.attempts+1,i.code FROM alert_intents i
  JOIN integration_deliveries d ON d.namespace='spool.'||i.project AND d.id=i.id WHERE d.state='queued'
 UNION ALL
 SELECT 'spool.workers.followup',project,id,attempts+1,code FROM follow_up_notices WHERE state='queued';

-- Capture at admission, including a Worker lost before it can record
-- approval_pending. Never keep the arguments, payload or replay key.
CREATE TRIGGER IF NOT EXISTS spool_standing_open AFTER INSERT ON agent_door_approvals
WHEN NEW.state='pending' AND json_extract(NEW.saved,'$.tool') IN
 ('spool.workers.alert_mail','spool.workers.alert_webhook','spool.workers.followup')
BEGIN
 INSERT INTO spool_standing_requests(project,tool,delivery,attempt,approval,expires)
 SELECT project,tool,id,attempt,NEW.id,round((julianday(json_extract(NEW.saved,'$.expires_at'))-2440587.5)*86400000)
 FROM spool_standing_queue
 WHERE tool=json_extract(NEW.saved,'$.tool') AND id=json_extract(NEW.saved,'$.args.id')
  AND (json_extract(NEW.saved,'$.args.item')=id||':'||attempt OR (
   instr(json_extract(NEW.saved,'$.args.item'),id||':'||attempt||':')=1
   AND length(substr(json_extract(NEW.saved,'$.args.item'),length(id||':'||attempt)+2)) BETWEEN 1 AND 12
   AND substr(json_extract(NEW.saved,'$.args.item'),length(id||':'||attempt)+2) NOT GLOB '*[^0-9a-z]*'))
 -- A second live question for the same attempt is ambiguous. A provider
 -- retry can replace an old, unanswered question.
 ON CONFLICT(tool,delivery) DO UPDATE SET attempt=excluded.attempt,approval=excluded.approval,expires=excluded.expires,
  ended=iif(excluded.attempt=attempt,'approval_unavailable',NULL)
  WHERE excluded.attempt>=attempt AND excluded.project=project;
END;

-- Mirror standing-send.ts closeMessages inside the answer transaction.
-- A late answer cannot touch the next provider attempt.
CREATE TRIGGER IF NOT EXISTS spool_standing_end AFTER UPDATE OF ended ON spool_standing_requests
WHEN NEW.ended IS NOT NULL AND NEW.ended<>'missing'
BEGIN
 UPDATE alert_mail_jobs SET state='blocked',code=NEW.ended,next_at=round((julianday('now')-2440587.5)*86400000)
  WHERE NEW.tool='spool.workers.alert_mail' AND project=NEW.project AND id=NEW.delivery AND state='queued' AND attempts+1=NEW.attempt;
 UPDATE follow_up_notices SET state='blocked',code=NEW.ended,next_at=round((julianday('now')-2440587.5)*86400000)
  WHERE NEW.tool='spool.workers.followup' AND project=NEW.project AND id=NEW.delivery AND state='queued' AND attempts+1=NEW.attempt;
 INSERT INTO integration_resolutions(namespace,id,delivery_id,at,outcome)
  SELECT namespace,lower(hex(randomblob(16))),id,round((julianday('now')-2440587.5)*86400000),json_object('kind','rejected','code',NEW.ended)
  FROM integration_deliveries WHERE NEW.tool='spool.workers.alert_webhook' AND namespace='spool.'||NEW.project
   AND id=NEW.delivery AND state='queued' AND attempts+1=NEW.attempt;
 UPDATE alert_intents SET code=NEW.ended WHERE NEW.tool='spool.workers.alert_webhook' AND project=NEW.project AND id=NEW.delivery
  AND EXISTS(SELECT 1 FROM integration_deliveries WHERE namespace='spool.'||NEW.project AND id=NEW.delivery AND state='queued' AND attempts+1=NEW.attempt);
 -- The history projection normally keeps the last signed HTTP response.
 -- A declined retry ends here. The earlier response stays in its own attempt.
 UPDATE alert_history SET code=NEW.ended WHERE NEW.tool='spool.workers.alert_webhook' AND project=NEW.project AND id=NEW.delivery
  AND historical=0 AND (code LIKE 'http_%_signature_sent' OR code LIKE 'slack_%')
  AND EXISTS(SELECT 1 FROM integration_deliveries WHERE namespace='spool.'||NEW.project AND id=NEW.delivery AND state='queued' AND attempts+1=NEW.attempt);
 UPDATE integration_deliveries SET state='rejected' WHERE NEW.tool='spool.workers.alert_webhook' AND namespace='spool.'||NEW.project
  AND id=NEW.delivery AND state='queued' AND attempts+1=NEW.attempt;
 DELETE FROM spool_standing_requests WHERE tool=NEW.tool AND delivery=NEW.delivery;
END;

-- No can discard the payload in this very write. A completed execution
-- normally already advanced the attempt. If it didn't, don't guess.
CREATE TRIGGER IF NOT EXISTS spool_standing_answer AFTER UPDATE OF state,saved ON agent_door_approvals
WHEN NEW.state NOT IN ('pending','executing') OR json_extract(NEW.saved,'$.tombstone') IS NOT NULL
 OR (NEW.state='pending' AND (json_type(NEW.saved,'$.args.id') IS NOT 'text' OR json_type(NEW.saved,'$.args.item') IS NOT 'text'))
BEGIN
 -- The door can refuse to run a Yes during Pause or under changed policy.
 -- Release that question. The normal ruling still governs the queued work.
 DELETE FROM spool_standing_requests WHERE approval=NEW.id AND NEW.state='refused'
  AND json_extract(NEW.result,'$.code') IN ('agents_paused','policy_unavailable','policy_unset','approval_evidence_changed');
 UPDATE spool_standing_requests SET ended=
  iif(NEW.state='rejected','approval_rejected',
  iif(NEW.state='expired','approval_expired',
  iif(NEW.state='pending' AND json_extract(NEW.saved,'$.tombstone') IS NULL,'missing','approval_unavailable')))
 WHERE approval=NEW.id
  -- Project erasure owns these same rows. Its fenced cascade must not
  -- acquire a new webhook resolution or lose a link behind its back.
  AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE id=json_extract(NEW.saved,'$.tombstone.erasure_id')
   AND entity='project' AND json_extract(subject,'$.id')=spool_standing_requests.project);
END;
CREATE TRIGGER IF NOT EXISTS spool_standing_lost AFTER DELETE ON agent_door_approvals
BEGIN
 UPDATE spool_standing_requests SET ended=iif(
  OLD.state='pending' AND expires<=round((julianday('now')-2440587.5)*86400000),'approval_expired','approval_unavailable')
 WHERE approval=OLD.id;
END;

-- A single transaction imports pre-upgrade questions, including ones whose
-- args were already retired on No. The principal and admission audit both
-- recorded the continuation. Never infer an attempt from a target alone.
CREATE TRIGGER IF NOT EXISTS spool_standing_import AFTER INSERT ON spool_work_gates
WHEN NEW.name='standing_messages_v1' AND EXISTS(SELECT 1 FROM spool_standing_queue)
BEGIN
 INSERT INTO spool_standing_requests(project,tool,delivery,attempt,approval,expires)
 WITH evidence AS (
  SELECT a.rowid seq,a.id approval,a.state,json_extract(a.saved,'$.tool') tool,
   coalesce(json_extract(a.saved,'$.args.id'),json_extract(a.saved,'$.summary.target.id'),json_extract(d.row,'$.resource.id')) delivery,
   coalesce(json_extract(a.saved,'$.args.item'),json_extract(a.saved,'$.principal.continuationItemId'),json_extract(d.row,'$.continuation_item_id')) item,
   round((julianday(json_extract(a.saved,'$.expires_at'))-2440587.5)*86400000) expires,
   round((julianday(d.at)-2440587.5)*86400000) asked,
   round((julianday(json_extract(a.saved,'$.declined.at'))-2440587.5)*86400000) declined
  FROM agent_door_approvals a LEFT JOIN agent_door_audit d ON d.id=json_extract(a.saved,'$.decision_id')
   AND json_extract(d.row,'$.approval.id')=a.id AND json_extract(d.row,'$.tool')=json_extract(a.saved,'$.tool')
  WHERE json_extract(a.saved,'$.tool') IN ('spool.workers.alert_mail','spool.workers.alert_webhook','spool.workers.followup')
   AND json_extract(a.saved,'$.tombstone') IS NULL
  UNION ALL
  -- If the request itself was retired before the queue recorded its wait,
  -- the admission proves only that this exact attempt had a question.
  SELECT -1,json_extract(d.row,'$.approval.id'),'missing',json_extract(d.row,'$.tool'),
   json_extract(d.row,'$.resource.id'),json_extract(d.row,'$.continuation_item_id'),NULL,
   round((julianday(d.at)-2440587.5)*86400000),NULL
  FROM agent_door_audit d WHERE json_type(d.row,'$.approval.id')='text' AND json_extract(d.row,'$.tombstone') IS NULL
   AND json_extract(d.row,'$.tool') IN ('spool.workers.alert_mail','spool.workers.alert_webhook','spool.workers.followup')
   AND NOT EXISTS(SELECT 1 FROM agent_door_approvals a WHERE a.id=json_extract(d.row,'$.approval.id'))
 ), prior AS MATERIALIZED (
  SELECT seq,approval,state,tool,item,expires,asked,declined,
   CAST(coalesce(delivery,substr(item,1,instr(item,':')-1)) AS TEXT) delivery FROM evidence
 ), candidates AS (
  SELECT q.*,p.approval,p.state,p.expires,p.seq,
   lead(p.asked) OVER (PARTITION BY q.tool,q.id ORDER BY p.seq) replaced
  FROM spool_standing_queue q LEFT JOIN prior p ON p.tool=q.tool AND p.delivery=q.id AND
   (p.item=q.id||':'||q.attempt OR (instr(p.item,q.id||':'||q.attempt||':')=1
    AND length(substr(p.item,length(q.id||':'||q.attempt)+2)) BETWEEN 1 AND 12
    AND substr(p.item,length(q.id||':'||q.attempt)+2) NOT GLOB '*[^0-9a-z]*'))
   -- An owner-authorized resend reuses the delivery and may even reuse
   -- the attempt number. Only the explicit later authorization counts.
   AND NOT EXISTS(SELECT 1 FROM follow_up_attention f WHERE q.tool<>'spool.workers.followup' AND f.source='alert' AND f.project=q.project
    AND f.source_id=q.id AND f.state='queued' AND f.updated>coalesce(p.declined,p.asked))
  -- Earlier Spool also marked live questions 'expired' when the owner
  -- approved their rule. Preserve a complete yes given within the window.
  WHERE NOT EXISTS(SELECT 1 FROM spool_agent_custody c WHERE p.state='expired' AND c.project=q.project
   AND json_extract(c.principal,'$.yes.at')>=p.asked AND json_extract(c.principal,'$.yes.at')<p.expires
   AND json_type(c.principal,'$.yes.missing') IS NULL AND (
    (q.tool='spool.workers.followup' AND c.kind='followup' AND c.id=q.project)
    OR (q.tool<>'spool.workers.followup' AND c.kind='alert' AND EXISTS(SELECT 1 FROM alert_intents i
     WHERE i.id=q.id AND i.project=c.project AND i.rule_id=c.id AND i.rule_revision=json_extract(c.principal,'$.revision')))))
 ), matched AS (
  -- A policy can supersede a live question. Asking again after it
  -- timed out cannot extend the deadline, even if a later request is open.
  SELECT *,row_number() OVER (PARTITION BY tool,id ORDER BY state='rejected' DESC,
   expires<=NEW.run_at AND (state='pending' OR state='expired' AND coalesce(replaced,NEW.run_at)>=expires) DESC,
   seq DESC) choice FROM candidates
 )
 SELECT project,tool,id,attempt,approval,expires FROM matched
 WHERE choice=1 AND (approval IS NOT NULL OR code='approval_pending')
 ON CONFLICT(tool,delivery) DO UPDATE SET approval=excluded.approval,attempt=excluded.attempt,expires=excluded.expires
  WHERE excluded.approval IS NOT NULL AND excluded.project=project;
 -- Old workers could have asked again after No. Supersede any other
 -- pending question for this delivery before consuming the winning link.
 UPDATE agent_door_approvals SET state='expired' WHERE state='pending' AND EXISTS(
  SELECT 1 FROM spool_standing_requests m WHERE m.tool=json_extract(saved,'$.tool')
   AND m.delivery=json_extract(saved,'$.args.id') AND m.approval IS NOT agent_door_approvals.id);
 -- Apply the same temporary refusals as spool_standing_answer.
 DELETE FROM spool_standing_requests WHERE EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=approval AND state='refused'
  AND json_extract(result,'$.code') IN ('agents_paused','policy_unavailable','policy_unset','approval_evidence_changed'));
 -- Each terminal update consumes its link. Keep only answerable ones.
 UPDATE spool_standing_requests SET ended='approval_rejected'
  WHERE EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=approval AND state='rejected');
 UPDATE spool_standing_requests SET ended='approval_expired'
  WHERE expires<=NEW.run_at AND EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=approval AND state IN ('pending','expired'));
 UPDATE spool_standing_requests SET ended='approval_unavailable'
  WHERE expires IS NULL OR NOT EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=approval AND state='pending'
   AND json_type(saved,'$.args.id')='text' AND json_type(saved,'$.args.item')='text');
END;

-- The first tick also finishes an interrupted installation of the above
-- schema. Settle elapsed deadlines before *any* scheduling (including the
-- private mail batch), even when policy now permits sending without asking.
CREATE TRIGGER IF NOT EXISTS spool_standing_due BEFORE UPDATE OF last_run ON alert_scheduler
BEGIN
 INSERT INTO spool_work_gates(name,pending,done,run_at) VALUES('standing_messages_v1',1,1,NEW.last_run) ON CONFLICT(name) DO NOTHING;
 UPDATE spool_standing_requests SET ended=iif(
  expires<=NEW.last_run AND EXISTS(SELECT 1 FROM agent_door_approvals WHERE id=approval AND state='pending'),
  'approval_expired','approval_unavailable')
 WHERE iif(ended IS NULL,coalesce(expires,0),0)<=NEW.last_run;
END;
INSERT INTO spool_work_gates(name,pending,done,run_at) VALUES('standing_messages_v1',1,1,round((julianday('now')-2440587.5)*86400000)) ON CONFLICT(name) DO NOTHING;
