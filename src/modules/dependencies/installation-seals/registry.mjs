const registry = 'rer_installation_sealed_columns';
const retired = 'rer_installation_retired_seals';

// SQLite strips IF NOT EXISTS from stored CREATE TABLE statements. Use these
// definitions for both table creation and the edition schema guard.
export const sealRegistryDefinitions = Object.freeze({
 [registry]: `CREATE TABLE ${registry} (table_name TEXT NOT NULL, id_column TEXT NOT NULL,
   cipher_column TEXT NOT NULL, domain TEXT NOT NULL UNIQUE, verified_kid TEXT, PRIMARY KEY(table_name,cipher_column))`,
 [retired]: `CREATE TABLE ${retired} (kid TEXT PRIMARY KEY NOT NULL)`,
});

async function checkColumn(db, {table, id, column}) {
 const fields = (await db.prepare('SELECT name,type,pk FROM pragma_table_info(?)').bind(table).all()).results;
 const key = fields.filter(field => field.pk);
 if (key.length !== 1 || key[0].name !== id || key[0].type.toUpperCase() !== 'TEXT' ||
     !fields.some(f => f.name === column && f.type.toUpperCase() === 'TEXT')) throw new Error('invalid-installation-seal-column');
}

// Old Workers can finish an in-flight write after the controller has scanned
// its page. Fence legacy and retired-key envelopes at the actual write boundary.
// Portability treats exactly these definitions as installation-local objects.
export function sealGuards({table, column}) {
 const value = `NEW."${column}"`, kid = `substr(${value}, -43)`;
 const guard = `typeof(${value}) <> 'text' OR substr(${value}, -44, 1) <> '.' OR
  length(${value}) - length(replace(${value}, '.', '')) <> 2 OR ${kid} GLOB '*[^A-Za-z0-9_-]*' OR
  EXISTS(SELECT 1 FROM ${retired} WHERE kid=${kid})`;
 return ['INSERT', `UPDATE OF "${column}"`].map((event, i) => {
  const name = `rer_seal$${table}$${column}$${i}`;
  return {name, table, sql:`CREATE TRIGGER "${name}" BEFORE ${event} ON "${table}" WHEN ${guard}
    BEGIN SELECT RAISE(ABORT,'installation-seal-write-refused'); END`};
 });
}
const writerGuards = (db, store) => sealGuards(store).flatMap(({name, sql}) =>
 [db.prepare(`DROP TRIGGER IF EXISTS "${name}"`), db.prepare(sql)]);

export async function prepareSealedColumns(db, stores, current, previous) {
 const exists = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(registry).first();
 if (exists) {
  const saved = (await db.prepare(`SELECT table_name,id_column,cipher_column,domain FROM ${registry}`).all()).results;
  for (const row of saved) {
   if (!stores.some(s => s.table === row.table_name && s.id === row.id_column && s.column === row.cipher_column && s.domain === row.domain))
    throw new Error('registered-installation-seal-missing');
  }
 }
 if (!stores.length) return;
 for (const store of stores) await checkColumn(db, store);
 await db.batch([
  ...Object.values(sealRegistryDefinitions).map(sql => db.prepare(sql.replace('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS '))),
  db.prepare(`DELETE FROM ${retired} WHERE kid=?`).bind(current),
  db.prepare(`INSERT OR IGNORE INTO ${retired}(kid) VALUES(?)`).bind(previous),
  ...stores.flatMap(s => [
   db.prepare(`INSERT INTO ${registry}(table_name,id_column,cipher_column,domain) VALUES(?,?,?,?)
    ON CONFLICT(table_name,cipher_column) DO UPDATE SET verified_kid=NULL`).bind(s.table,s.id,s.column,s.domain),
   ...writerGuards(db,s),
  ]),
 ]);
}

export async function completeSealedColumn(db, store, kid) {
 const args = [store.table, store.column];
 await db.prepare(`UPDATE ${registry} SET verified_kid=? WHERE table_name=? AND cipher_column=?`).bind(kid,...args).run();
 const row = await db.prepare(`SELECT verified_kid FROM ${registry} WHERE table_name=? AND cipher_column=?`).bind(...args).first();
 if (row?.verified_kid !== kid) throw new Error('installation-seal-completion-unverified');
}
