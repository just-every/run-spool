import { Buffer } from 'node:buffer';
import type { D1Sql } from '../../modules/import-kit/src/d1/types';
import { jsonChunks } from '../../modules/import-kit/src/d1/sets';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import type { DoorPlanRow, DoorRequest } from '../../modules/import-kit/src/door/types';
import { CHUNK_BYTES } from '../../modules/import-kit/src/door/uploads';
import { sha256 } from '../../modules/import-kit/src/provenance/identity';

export function unavailable(): never { throw new DoorError('retained_source_unavailable',409); }
export function mismatch(): never { throw new DoorError('retained_source_mismatch',409); }

type Header = {id:string;total_bytes:number;total_chunks:number};
type Chunk = {ordinal:number;size:number;sha256:string;base64:string};

/** The Business archive is separate from both job and plan custody. Its bytes
 * survive strict import reversal. Project/person erasure may withdraw them.
 * Compare the actual bytes at commit, even if a changed row repeats its hash. */
export async function retainedCopy(request:DoorRequest, row:Pick<DoorPlanRow,'installation_id'|'namespace'|'bundle_sha256'>) {
 const db=request.options.database;
 const archive=await db.prepare(`SELECT id,total_bytes,total_chunks FROM ik_door_archives a
  WHERE installation_id=? AND namespace=? AND bundle_sha256=? AND tool='sentry'
  AND EXISTS(SELECT 1 FROM ik_door_archive_chunks c WHERE c.archive_id=a.id)
  ORDER BY a.rowid LIMIT 1`).bind(row.installation_id,row.namespace,row.bundle_sha256).first<Header>();
 if (!archive || !Number.isSafeInteger(archive.total_bytes) || archive.total_bytes<1 ||
     archive.total_bytes>Math.min(request.access.maxBytes,2*1024*1024) ||
     archive.total_chunks!==Math.ceil(archive.total_bytes/CHUNK_BYTES)) unavailable();
 const chunks:Chunk[]=[];
 while (chunks.length<archive.total_chunks) {
  const {results}=await db.prepare(`SELECT ordinal,size,sha256,base64 FROM ik_door_archive_chunks
   WHERE archive_id=? AND ordinal>=? ORDER BY ordinal LIMIT 8`).bind(archive.id,chunks.length).all<Chunk>();
  if (!results.length) unavailable();
  for (const chunk of results) {
   if (chunk.ordinal!==chunks.length || chunk.ordinal>=archive.total_chunks ||
       chunk.size!==Math.min(CHUNK_BYTES,archive.total_bytes-chunk.ordinal*CHUNK_BYTES) ||
       chunk.base64.length!==Math.ceil(chunk.size/3)*4) mismatch();
   chunks.push(chunk);
  }
 }
 const parts=chunks.map(chunk=>{
  const part=Buffer.from(chunk.base64,'base64');
  if (part.length!==chunk.size || part.toString('base64')!==chunk.base64 || sha256(part)!==chunk.sha256) mismatch();
  return part;
 });
 const bytes=Buffer.concat(parts);
 if (sha256(bytes)!==row.bundle_sha256) mismatch();
 const clauses=[`EXISTS(SELECT 1 FROM ik_door_archives a WHERE id=? AND installation_id=? AND namespace=? AND tool='sentry'
  AND bundle_sha256=? AND total_bytes=? AND total_chunks=? AND total_chunks=(SELECT count(*) FROM ik_door_archive_chunks c WHERE c.archive_id=a.id))`];
 const params:unknown[]=[archive.id,row.installation_id,row.namespace,row.bundle_sha256,archive.total_bytes,archive.total_chunks];
 for (const group of jsonChunks(chunks.map(c=>[c.ordinal,c.size,c.sha256,c.base64]),768*1024)) {
  clauses.push(`NOT EXISTS(SELECT 1 FROM json_each(?) e WHERE NOT EXISTS(SELECT 1 FROM ik_door_archive_chunks c
   WHERE c.archive_id=? AND c.ordinal=json_extract(e.value,'$[0]') AND c.size=json_extract(e.value,'$[1]')
   AND c.sha256=json_extract(e.value,'$[2]') AND c.base64=json_extract(e.value,'$[3]')))`);
  params.push(group,archive.id);
 }
 return {id:archive.id,bytes,guard:{sql:clauses.join(' AND '),params} satisfies D1Sql};
}
