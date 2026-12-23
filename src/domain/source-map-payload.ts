import { canonical } from './privacy';
import { fromBase64, toBase64 } from './sentry-cli/base64';
import { mapPacksTooLarge, sourceMapByteLimit } from './source-map-limit';

/** D1 refuses a string or a row over 2,000,000 bytes; the rest of the row is identity. */
export const storedMapByteLimit = 1_950_000;
/** Up to here a map is stored as its own JSON text, byte for byte. */
const plainByteLimit = 1024 * 1024;
/** Source Map V3 has no such field and validateMap refuses it, so no uploaded map can carry it. */
const field = 'spool_gzip';
export const packedMapPrefix = `{"${field}":`;

const size = (text: string) => new TextEncoder().encode(text).length;
async function through(bytes: Uint8Array, transform: CompressionStream | DecompressionStream, limit: number) {
 const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(transform).getReader();
 const parts: Uint8Array[] = []; let total = 0;
 for (;;) {
  const { done, value } = await reader.read(); if (done) break;
  total += value.byteLength;
  if (total > limit) { await reader.cancel(); throw new Error('Packed map exceeds its limit'); }
  parts.push(value);
 }
 return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
}

/** The text one artifact row holds for a validated map. The embedded sources are compressed first, which leaves
 * the mappings readable to a release without this reader; everything is, when that is still too long for a row. */
export async function packMap(text: string): Promise<string> {
 if (size(text) <= plainByteLimit) return text;
 const map = JSON.parse(text) as Record<string, unknown>;
 let packed = '';
 for (const moved of [['sourcesContent'], Object.keys(map).filter(key => key !== 'version')]) {
  const inside: Record<string, unknown> = {}, outside = { ...map };
  for (const key of moved) if (key in map) { inside[key] = map[key]; delete outside[key]; }
  if (size(JSON.stringify(outside)) > storedMapByteLimit) continue;
  const bytes = await through(new TextEncoder().encode(JSON.stringify(inside)), new CompressionStream('gzip'), sourceMapByteLimit);
  packed = JSON.stringify({ [field]: toBase64(bytes), ...outside });
  if (size(packed) <= storedMapByteLimit) return packed;
 }
 throw new Error(mapPacksTooLarge(size(text), size(packed), storedMapByteLimit));
}

export async function readMap(payload: string): Promise<any> {
 const { [field]: packed, ...map } = JSON.parse(payload);
 if (packed === undefined) return map;
 return { ...map, ...JSON.parse(new TextDecoder().decode(await through(fromBase64(packed), new DecompressionStream('gzip'), sourceMapByteLimit))) };
}

/** The map text its digest covers, whichever way the row holds it. */
export async function mapText(payload: string): Promise<string> {
 return payload.startsWith(packedMapPrefix) ? canonical(await readMap(payload)) : payload;
}
