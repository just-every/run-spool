import { completedRestore, firstRunColumns, firstRunFingerprint, firstRunImage, firstRunRows, restoredFirstRunMarker } from './first-run-rows.mjs';
import { asciiFold } from './sqlite-tokens.mjs';
import { all, quote, statement } from './storage.mjs';

export async function firstRunState(db) {
 const tables = await all(db, "SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('rer_first_run','rer_first_run_rows','rer_portability_jobs')");
 const has = name => tables.some(table => table.name === name);
 const restored = Boolean(
  (has('rer_first_run') && await statement(db, 'SELECT 1 FROM rer_first_run WHERE hash=?', restoredFirstRunMarker).first()) ||
  (has('rer_portability_jobs') && await db.prepare(`${completedRestore} LIMIT 1`).first())
 );
 const records = new Map();
 // An older restore could leave installer fingerprints for an empty table.
 // A completed restore takes precedence over any installation-local claim
 // that these rows are defaults, including a byte-identical owner row.
 if (!restored && has(firstRunRows)) for (const {name, fingerprints} of await all(db, `SELECT name,fingerprints FROM ${firstRunRows}`)) {
  const key = asciiFold(name), hashes = records.get(key) ?? [];
  // Declarative starters record exact native images in their D1 transaction;
  // legacy answer hooks write hashes computed in JavaScript after inserting.
  const record = JSON.parse(fingerprints);
  const certified = Array.isArray(record) ? record :
   await Promise.all(record.images.map(image => firstRunFingerprint(record.columns, image)));
  records.set(key, hashes.concat(certified));
 }
 return {
  restored,
  // The first-run tables this installation already has. A restore adds neither.
  tables: { marker: has('rer_first_run'), rows: has(firstRunRows) },
  has: name => records.has(asciiFold(name)),
  async seeded(name) {
   const hashes = records.get(asciiFold(name));
   if (!hashes?.length || (await statement(db, `SELECT count(*) AS n FROM ${quote(name)}`).first()).n !== hashes.length) return;
   const columns = await firstRunColumns(db, name);
   if (!columns.length) return;
   const images = (await all(db, imageSql(name, columns))).map(row => row.image);
   const found = await Promise.all(images.map(image => firstRunFingerprint(columns, image)));
   if (JSON.stringify(found.sort()) === JSON.stringify([...hashes].sort())) return {name, columns, images, firstRun: true};
  },
 };
}

export function restoredFirstRun(db, tables, present) {
 // A completed archive initializes this database even if the archive is empty
 // and no Worker has served yet: its completed import job records that, and the
 // marker repeats it where first run already keeps one. Restored rows are the
 // owner's data, including rows that match old starter images in tables that
 // were empty before restore. Write only the first-run tables this installation
 // already has, so a seed's own table inventory still accepts its next export.
 return [
  ...(present.marker ? [statement(db, 'INSERT OR IGNORE INTO rer_first_run(hash, applied_at) VALUES (?, ?)', restoredFirstRunMarker, new Date().toISOString())] : []),
  ...(present.rows ? [statement(db, `UPDATE ${firstRunRows} SET fingerprints='[]' WHERE name IN (SELECT value FROM json_each(?))`, JSON.stringify(tables))] : []),
 ];
}

const imageSql = (name, columns) => `SELECT ${firstRunImage(columns)} AS image FROM ${quote(name)}`;
export const firstRunCondition = ({name, columns, images}) => [
 `(SELECT count(*) FROM ${quote(name)})=? AND NOT EXISTS(
   SELECT image,count(*) FROM (${imageSql(name, columns)}) GROUP BY image
   EXCEPT SELECT value,count(*) FROM json_each(?) GROUP BY value)`,
 images.length, JSON.stringify(images),
];
