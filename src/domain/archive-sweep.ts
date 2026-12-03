import { abortExport } from '../modules/portability/export.mjs';

/** A one-shot archive's snapshot (its rer_portability_snap_* copies, parts and segments) lives only as long as its
 * download. One nobody is reading any more (a dropped response body, a Worker that stopped before its cleanup) is
 * aborted once it has been idle this long: the next archive request and the scheduled handler both sweep it. */
export const staleExportAge = 30 * 60_000;
/** A download still streaming records `readAt` at most this often (archive-stream.ts), so it is never idle that long. */
export const exportTouchInterval = 5 * 60_000;
// ?1 is the current time in milliseconds. Base records each export's start as manifest.exportedAt at creation.
const lastActive = `max(COALESCE((julianday(json_extract(metadata,'$.manifest.exportedAt'))-2440587.5)*86400000,0),
 COALESCE(json_extract(metadata,'$.readAt'),0))`;
export const staleExportSql = `kind='export' AND phase IN ('building','complete') AND ${lastActive}<=?1-${staleExportAge}`;

/** Marks an export as still being read. */
export function touchExport(db: D1Database, id: string, time: number) {
 return db.prepare("UPDATE rer_portability_jobs SET metadata=json_set(metadata,'$.readAt',?) WHERE id=? AND kind='export' AND phase='complete'")
  .bind(time, id).run();
}

const snapshotName = /^rer_portability_snap_[0-9a-f]{32}_\d+$/;
/** Base's own abort for one export job: drops exactly the copies that job recorded (each name and name_meta), its parts,
 * segments and object inventory, and marks it aborted. A job of any other kind is refused as not found, and a job that
 * names any copy outside rer_portability_snap_* is refused before anything is dropped. */
export async function abortArchiveExport(db: D1Database, id: string) {
 const row = await db.prepare("SELECT json_extract(metadata,'$.copies') copies FROM rer_portability_jobs WHERE id=? AND kind='export'")
  .bind(id).first<{ copies: string | null }>();
 if (row && !Object.values(JSON.parse(row.copies ?? '{}')).every(name => typeof name === 'string' && snapshotName.test(name)))
  throw new Error('Export names a copy outside rer_portability_snap_*');
 return await abortExport({ db }, id) as { id: string; kind: 'export'; phase: string };
}

/** Aborts at most `limit` idle exports, longest idle first; returns their ids. */
export async function sweepStaleExports(db: D1Database, time: number, limit = 1) {
 const { results } = await db.prepare(`SELECT id FROM rer_portability_jobs WHERE ${staleExportSql}
  ORDER BY ${lastActive},id LIMIT ?2`).bind(time, limit).all<{ id: string }>();
 for (const { id } of results) await abortArchiveExport(db, id);
 return results.map(row => row.id);
}
