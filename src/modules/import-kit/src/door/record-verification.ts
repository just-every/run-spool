import { canonicalJson } from '../provenance/identity.ts';
import { incomplete } from './record-chain.ts';
import { recordKey } from './record-writes.ts';
import type { DoorRequest, DoorSnapshot } from './types.ts';

/** Indexed bodies are a projection of the sealed snapshot. In particular, a
 * surviving key can't vouch for the targets or source identity inside it. */
export async function verifyRecordRows(request:DoorRequest,snapshot:Readonly<DoorSnapshot>) {
  for (let start=0;start<snapshot.records.length;) {
    const {results}=await request.options.database.prepare(`SELECT ordinal,record_key,body FROM ik_door_records
      WHERE plan_id=? AND ordinal>=? ORDER BY ordinal LIMIT 80`).bind(snapshot.id,start)
      .all<{ordinal:number;record_key:string;body:string}>();
    if (!results.length) throw incomplete();
    for (const row of results) {
      const record=snapshot.records[start];
      if (!record || row.ordinal!==start || row.record_key!==recordKey(record)) throw incomplete();
      let body;
      try { body=JSON.parse(row.body); } catch { throw incomplete(); }
      if (canonicalJson(body)!==canonicalJson(record)) throw incomplete();
      start++;
    }
  }
}
