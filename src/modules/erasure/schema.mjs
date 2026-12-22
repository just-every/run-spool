import { readAll, statement, insist } from './sql.mjs';

/** Columns and foreign keys as one step sees them, read in one D1 call instead of
 * one PRAGMA per table per use. Schema only: no row of any table is read. */
async function read(db, d) {
  const named = [...new Set([...d.tracked, ...d.redact.map(r => r.table), ...d.retain.map(r => r.table)])];
  const [columns, links, triggers] = await readAll(db, [
    statement(db, 'SELECT t.value AS owner,c.name,c.pk FROM json_each(?) t JOIN pragma_table_info(t.value) c ORDER BY t.key,c.cid', JSON.stringify(named)),
    statement(db, `SELECT m.name AS owner,f.id,f.seq,f."table",f."from",f."to",f.on_delete FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f
      WHERE m.type='table' AND m.sql LIKE '%REFERENCES%' ORDER BY m.name,f.id,f.seq`),
    statement(db, "SELECT sql FROM sqlite_master WHERE type='trigger' AND (sql LIKE '%DELETE%FROM%' OR sql LIKE '%REPLACE%')"),
  ]);
  const keys = new Map();
  for (const table of named) {
    const own = columns.filter(c => c.owner === table), pk = own.filter(c => c.pk).sort((a, b) => a.pk - b.pk).map(c => c.name);
    if (own.length) keys.set(table, { columns: own.map(c => c.name), pk: pk.length ? pk : ['rowid'] });
  }
  const removals = new Set(triggers.flatMap(({ sql }) => [...sql.matchAll(/\b(?:DELETE\s+FROM|REPLACE(?:\s+INTO)?)\s+["'`[]?(\w+)/gi)].map(m => m[1])));
  return { keys, links, removals };
}

/** The same database, remembering its schema for as long as this view is used:
 * one step or one preview. A later step reads the schema again. */
export function schemaView(db, d) {
  let schema;
  return new Proxy(db, { get(target, key) {
    if (key === 'erasureSchema') return () => schema ??= read(target, d);
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  } });
}

export async function tableKeys(db, table) {
  const found = (await db.erasureSchema()).keys.get(table);
  insist(found, 'unknown_table:' + table);
  return found;
}
/** Every table some trigger deletes from or replaces in. */
export const triggerRemovals = async db => (await db.erasureSchema()).removals;
/** Every foreign key in the database: the table holding it is `owner`. */
export const foreignKeys = async db => (await db.erasureSchema()).links;
