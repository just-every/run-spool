import type { DoorPlanRow, DoorRequest } from './types.ts';
import { readD1ImportJob } from '../d1/jobs.ts';
import { recordScope, restoreRecordHead } from './record-writes.ts';
import { incomplete } from './record-chain.ts';
import { recordView } from './record-view.ts';
import { DoorError } from './protocol.ts';
import { kitContext } from './authority.ts';
import { lineage, sql, statement } from './store.ts';

/** Pin predecessor job custody and both projections across native reversal.
 * The final kit transaction publishes both head references with its job state. */
export async function indexedUndoGuard(request:DoorRequest,row:DoorPlanRow) {
  const current=await lineage(request);
  if(current.head_id!==row.id || current.pending_id)throw new DoorError('import_superseded',409);
  const db=request.options.database,scope=recordScope(request);
  const state=await db.prepare('SELECT live_revision FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=?')
    .bind(...scope,row.id).first<{live_revision:number}>();
  if(!state)throw incomplete();
  const {cert,live}=await recordView(request,row.id);
  let predecessor=sql('1');
  if(row.previous_id) {
    const prior=await db.prepare(`SELECT p.job_id,p.record_kit_namespace,p.record_mapping,j.fence,s.revision
      FROM ik_door_plans p JOIN ik_jobs j ON j.id=p.job_id LEFT JOIN ik_d1_custody_states s ON s.job_id=j.id
      WHERE p.id=? AND j.state='completed'`).bind(row.previous_id)
      .first<{job_id:string;record_kit_namespace:string;record_mapping:string;fence:number;revision:number|null}>();
    if(!prior)throw incomplete();
    const ctx=kitContext(request,{id:row.previous_id,kitNamespace:prior.record_kit_namespace,plan:{mappingVersion:prior.record_mapping}});
    if((await readD1ImportJob(prior.job_id,ctx)).state!=='completed')throw incomplete();
    predecessor=sql(`EXISTS(SELECT 1 FROM ik_door_plans p JOIN ik_jobs j ON j.id=p.job_id
      LEFT JOIN ik_d1_custody_states s ON s.job_id=j.id WHERE p.id=? AND j.id=? AND j.state='completed'
      AND j.fence=? AND s.revision IS ?)`,row.previous_id,prior.job_id,prior.fence,prior.revision);
  }
  const before=sql(`EXISTS(SELECT 1 FROM ik_door_namespaces WHERE installation_id=? AND namespace=? AND head_id=?
    AND pending_id IS NULL AND live_revision=?) AND ${cert.sql} AND ${predecessor.sql}`,...scope,row.id,state.live_revision,...cert.params!,...predecessor.params??[]);
  if(!await statement(db,sql('SELECT 1 WHERE '+before.sql,...before.params!)).first())throw incomplete();
  return {precondition:before,
    completion:[...restoreRecordHead(request,row.previous_id,live===null?undefined:row.id),
      sql('UPDATE ik_door_namespaces SET head_id=? WHERE installation_id=? AND namespace=?',row.previous_id,...scope),
      sql('UPDATE ik_door_namespaces SET live_verified=live_revision WHERE installation_id=? AND namespace=?',...scope)]};
}
