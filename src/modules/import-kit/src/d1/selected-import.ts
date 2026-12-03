import type { PersistedImport } from '../types.ts';
import type { D1ImportContext, D1Sql } from './types.ts';
import { authorize, guard, readAtomic, sql } from './database.ts';
import { requestContext } from './budget.ts';
import { provenanceSet } from './provenance-set.ts';
import { jsonChunks } from './sets.ts';

type TargetKey = { kind: string; id: string };
type Selection = { targets: readonly TargetKey[] } | { jobId: string };
type Held = Record<string, any> & { job_id: string; custody_revision: number | null };
const keyed = (target: TargetKey) => JSON.stringify([target.kind, target.id]);

/** A scoped native and provenance read. Active provenance is unique by native
 * target, so neither a dormant job nor an unrelated import can widen this set.
 * Intended for strict adapters: cross-job preserved history needs its own closure. */
export async function readD1SelectedImport(input: D1ImportContext, selection: Selection): Promise<PersistedImport> {
  const context = requestContext(input), { database: db, targets } = context.storage;
  if (!targets.listSelected) throw new Error('IMPORT_SELECTED_TARGETS_REQUIRED');
  await authorize(context, 'read');
  const direct = 'targets' in selection;
  const keys = direct ? [...new Map(selection.targets.map(target => [keyed(target), target])).values()] : [];
  const from=direct?'FROM json_each(?) k CROSS JOIN ik_provenance p':'FROM ik_provenance p';
  const where=direct
    ? `WHERE p.destination=? AND p.target_kind=json_extract(k.value,'$[0]') AND p.target_id=json_extract(k.value,'$[1]') AND p.reversed=0`
    : 'WHERE p.job_id=? AND p.reversed=0 AND p.destination=?';
  const batches=direct?jsonChunks(keys.map(key=>[key.kind,key.id])).map(body=>[body,context.destination]):[[selection.jobId,context.destination]];
  const raw: Held[] = [], fences: D1Sql[] = [];
  for (const params of batches) {
    const {results}=await db.prepare(`SELECT p.*,s.revision AS custody_revision ${from}
      LEFT JOIN ik_d1_custody_states s ON s.job_id=p.job_id ${where}`).bind(...params).all<Held>();
    raw.push(...results);
    fences.push(guard(sql(`(SELECT count(*) ${from} ${where})=?`,...params,results.length)));
  }
  const revisions = new Map<string, number>();
  for (const row of raw) {
    const rev = row.custody_revision;
    if (!Number.isSafeInteger(rev) || rev! < 0) throw new Error('IMPORT_CUSTODY_STATE_REQUIRED');
    if (revisions.has(row.job_id) && revisions.get(row.job_id) !== rev) throw new Error('IMPORT_ATOMIC_GUARD');
    revisions.set(row.job_id, rev!);
  }
  const { decoded: provenance, jobs } = await provenanceSet(raw, context, undefined);
  // A preserved-undo adapter may close over predecessor/successor jobs. Every
  // one must have been included in the initial read before it can be published.
  for (const job of jobs) if (!revisions.has(job)) throw new Error('IMPORT_ATOMIC_GUARD');
  for (const chunk of jsonChunks([...revisions])) fences.push(guard(sql(`NOT EXISTS(
    SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
      SELECT 1 FROM ik_d1_custody_states s WHERE s.job_id=json_extract(j.value,'$[0]') AND s.revision=json_extract(j.value,'$[1]')
    ))`, chunk)));
  const selected = await targets.listSelected(db, context.destination, direct ? keys : provenance.map(row => ({
    kind: row.targetKind, id: row.targetId,
  })));
  await readAtomic(context, [...fences, ...selected.guards.map(guard)]);
  return { rows: selected.rows, provenance };
}
