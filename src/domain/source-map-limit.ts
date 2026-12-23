/** One source map's JSON text. docs/SOURCE-MAPS.md says why it is this size; packages/sdk repeats it. */
export const sourceMapByteLimit = 4 * 1024 * 1024;
/** A map in its request: a client may escape or space the JSON more than the measured text does. */
export const mapRequestLimit = 2 * sourceMapByteLimit;
const remedy = 'Split the bundle into smaller chunks, or build the map without sourcesContent.';
const measured = (bytes: number) => `${bytes} bytes (${(bytes / 1048576).toFixed(1)} MiB)`;

export const mapTooLarge = (bytes: number) => `Map is ${measured(bytes)}; at most 4 MiB (${sourceMapByteLimit} bytes) is accepted. ${remedy}`;
export const mapRequestTooLarge = (bytes: number) => `Map request is ${measured(bytes)}; at most 8 MiB is read, for a map of at most 4 MiB. ${remedy}`;
export const mapPacksTooLarge = (bytes: number, packed: number, limit: number) =>
 `Map is ${measured(bytes)} and compresses to ${packed} bytes; at most ${limit} can be stored. ${remedy}`;
export const mapHasTooMany = (kind: string, count: number, limit: number) => `Map has ${count} ${kind}; at most ${limit} are read. Split the bundle into smaller chunks.`;
