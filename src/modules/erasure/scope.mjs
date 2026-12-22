import { all, statement, canonicalJson, quote } from './sql.mjs';
import { tableKeys, triggerRemovals } from './schema.mjs';

/** Temporary private scope, cleared atomically at completion. It lets a later
 * batch find new copies through parents that an earlier batch already deleted. */
export async function readScope(db, id) {
  return (await all(db, "SELECT table_name,key_json,row_json FROM rer_erasure_scope WHERE operation=? AND kind='graph'", id)).map(r => ({ table: r.table_name, key: JSON.parse(r.key_json), row: JSON.parse(r.row_json) }));
}
export async function scopeStatements(db, d, plan, id, entries = plan.entries, { whole = true } = {}) {
  const out = [];
  for (const { table, row, key } of entries) {
    out.push(statement(db, "INSERT OR IGNORE INTO rer_erasure_scope VALUES(?,'graph',?,?,?)", id, table, canonicalJson(key), canonicalJson(row)));
  }
  if (whole && d.root.redact && plan.root) {
    const identity = Object.fromEntries((d.root.redact.identityColumns ?? []).map(c => [c, plan.root.row[c]]));
    out.push(statement(db, "INSERT INTO rer_erasure_scope SELECT ?,'identity',?,?,? WHERE NOT EXISTS(SELECT 1 FROM rer_erasure_scope WHERE operation=? AND kind='identity')", id, d.root.table, canonicalJson(plan.subject), canonicalJson(identity), id));
  }
  return out;
}
const retainedRows = async (db, table) => {
  const { pk } = await tableKeys(db, table), key = pk.length === 1 ? quote(pk[0]) : null;
  return { table: quote(table), last: key ? `max(${key})` : 'NULL', within: key ? ` AND ${key}<=json_extract(s.row_json,'$.last')` : '' };
};
/** Retained tables hold the whole installation's history. A batch counts them when
 * it starts and again after its effects; no key is copied. The highest key keeps a
 * row the batch adds from standing in for one that is gone. A slice deletes only
 * declared rows, so it counts only the tables a trigger could remove a row from:
 * its cost follows the slice, not the history. */
async function countedTables(db, d, whole) {
  const reachable = whole ? null : await triggerRemovals(db);
  return d.retain.map(r => r.table).filter(table => whole || reachable.has(table));
}
export async function retainStatements(db, d, id, whole = true) {
  const out = [statement(db, "DELETE FROM rer_erasure_scope WHERE operation=? AND kind='retain'", id)];
  for (const table of await countedTables(db, d, whole)) {
    const rows = await retainedRows(db, table);
    out.push(statement(db, `INSERT INTO rer_erasure_scope SELECT ?,'retain',?,'{}',json_object('rows',count(*),'last',${rows.last}) FROM ${rows.table}`, id, table));
  }
  return out;
}
export async function retainedChecks(db, d, id, whole = true) {
  const out = [];
  for (const table of await countedTables(db, d, whole)) {
    const rows = await retainedRows(db, table);
    out.push(statement(db, `INSERT INTO rer_erasure_guard(value,retained) SELECT 1,CASE WHEN (EXISTS(SELECT 1 FROM rer_erasure_scope s WHERE s.operation=? AND s.kind='retain' AND s.table_name=? AND (SELECT count(*) FROM ${rows.table} WHERE 1${rows.within})>=json_extract(s.row_json,'$.rows'))) THEN 1 ELSE 0 END`, id, table));
  }
  return out;
}
export async function readRedaction(db, id) {
  const rows = await all(db, "SELECT kind,row_json FROM rer_erasure_scope WHERE operation=? AND kind IN ('identity','redaction')", id);
  return Object.fromEntries(rows.map(r => [r.kind, JSON.parse(r.row_json)]));
}
export const forgetScope = (db, id) => statement(db, 'DELETE FROM rer_erasure_scope WHERE operation=?', id);
