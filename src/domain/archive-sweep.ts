import { abortExport } from '../modules/portability/export.mjs';

/** A one-shot archive's snapshot (its rer_portability_snap_* copies, parts and segments) lives only as long as its
 * download. One nobody finished reading (a dropped response body, a Worker that stopped before its cleanup) is aborted
 * once it is this old: the next archive request and the scheduled handler both sweep it. */
export const staleExportAge = 30 * 60_000;
// ?1 is the current time in milliseconds. Base records each export's start as manifest.exportedAt.
export const staleExportSql = `kind='export' AND phase IN ('building','complete')
 AND (julianday(json_extract(metadata,'$.manifest.exportedAt'))-2440587.5)*86400000<=?1-${staleExportAge}`;

/** Base's own abort for one export job: drops exactly the copies that job recorded, its parts, segments and object
 * inventory, and marks it aborted. Nothing else is touched; a job of any other kind is refused as not found. */
export async function abortArchiveExport(db: D1Database, id: string) {
 return await abortExport({ db }, id) as { id: string; kind: 'export'; phase: string };
}

/** Aborts at most `limit` stale exports, oldest first; returns their ids. */
export async function sweepStaleExports(db: D1Database, time: number, limit = 2) {
 const { results } = await db.prepare(`SELECT id FROM rer_portability_jobs WHERE ${staleExportSql}
  ORDER BY json_extract(metadata,'$.manifest.exportedAt'),id LIMIT ?2`).bind(time, limit).all<{ id: string }>();
 for (const { id } of results) await abortArchiveExport(db, id);
 return results.map(row => row.id);
}
