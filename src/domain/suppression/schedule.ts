import {auditCommit,auditContextStatements} from '../audit/context';
import {auditLabels,serviceBinding,subjectBinding} from '../audit/identity';
import {s} from '../operators/common';
import type {Room} from '../scheduled/calls';
import {suppressionEligible} from './eligible';

// Three calls end this many archives; the rest end with the next minute's run.
const perRun=25,calls=3;
type Ended={id:string;project:string;issue:string;mode:string;reason:string;forecast:number|null;occurrence_target:number|null;user_target:number|null;revision:number};

/** Reopens the issues whose archive condition is met. An archive that still holds costs nothing here. */
export async function scheduleSuppression(env:{DB:D1Database},time:number,room:Room=()=>true){
 if(!Number.isSafeInteger(time)||time<0)throw new Error('Invalid suppression schedule time');
 if(!room(calls))return;
 const db=env.DB,rows=(await s(db,`SELECT issue_suppressions.*,i.revision FROM issue_suppressions JOIN issues i ON i.project=issue_suppressions.project AND i.id=issue_suppressions.issue
  WHERE issue_suppressions.state='active' AND issue_suppressions.historical=0 AND i.state='suppressed' AND issue_suppressions.mode<>'forever'
  AND ${suppressionEligible('?1')} ORDER BY issue_suppressions.started,issue_suppressions.id LIMIT ${perRun}`,time).all<Ended>()).results;
 if(!rows.length)return;
 const [label,...labels]=await auditLabels(db,[serviceBinding('alerts'),...rows.flatMap(row=>[
  subjectBinding('issue',row.issue,row.project),subjectBinding('project',row.project,row.project)])]);
 const actor={kind:'service' as const,label};
 await db.batch(rows.flatMap((row,k)=>{
  const [open,close]=auditContextStatements(db,{actor,action:'automation.follow_up',subject:{kind:'issue',label:labels[2*k]},projectLabel:labels[2*k+1]});
  const detail=JSON.stringify({suppression:row.id,mode:row.mode,reason:row.reason,forecast:row.forecast,occurrenceTarget:row.occurrence_target,userTarget:row.user_target});
  // The winning state transition is the witness carried by changes() through
  // reopening, history and attention. Concurrent ticks commit exactly once.
  return [open,
   s(db,`UPDATE issue_suppressions SET state='expired',ended=?1 WHERE id=?2 AND project=?3 AND state='active' AND historical=0 AND ${suppressionEligible('?1')}
    AND EXISTS(SELECT 1 FROM issues WHERE project=issue_suppressions.project AND id=issue_suppressions.issue AND state='suppressed' AND revision=?4)`,time,row.id,row.project,row.revision),
   s(db,"UPDATE issues SET state='open',revision=revision+1 WHERE project=? AND id=? AND state='suppressed' AND revision=? AND changes()=1",row.project,row.issue,row.revision),
   // As when a person reopens it, the next occurrence raises the reactivation alert.
   s(db,`INSERT INTO alert_reactivation_markers SELECT project,id,revision FROM issues WHERE project=? AND id=? AND changes()=1
    ON CONFLICT(project,issue) DO UPDATE SET revision=excluded.revision`,row.project,row.issue),
   s(db,`INSERT INTO issue_activity(id,project,issue,kind,actor_kind,actor_label,detail,created)
    SELECT ?,?,?,'suppression_expired',?,?,?,? WHERE changes()=1`,crypto.randomUUID(),row.project,row.issue,actor.kind,actor.label,detail,time),
   s(db,`INSERT INTO follow_up_attention(id,project,source,source_id,due,state,reason,created,updated)
    SELECT ?,?,'alert',?,?,'overdue','suppression_expired',?,? WHERE changes()=1 ON CONFLICT(project,source,source_id) DO NOTHING`,crypto.randomUUID(),row.project,'suppression:'+row.id,time,time,time),
   auditCommit(db,'changes()=1'),close];
 }));
}
