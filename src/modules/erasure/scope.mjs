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
/** `within` keeps a row without a key: SQLite allows NULL in a TEXT primary key, and the first count includes it. */
const retainedRows = async (db, table) => {
  const { pk } = await tableKeys(db, table), key = pk.length === 1 ? quote(pk[0]) : null;
  return { table: quote(table), last: key ? `max(${key})` : 'NULL', within: key ? ` AND (${key}>json_extract(s.row_json,'$.last')) IS NOT 1` : '' };
};
/** Retained tables hold the whole installation's history. A batch deletes only
 * declared rows, so only a trigger could remove a retained one. Tables a trigger
 * deletes from are compared key by key, because a row added in the same batch could
 * stand in for a lost one in a count. The others are counted when the batch starts
 * and again after its effects, and a slice leaves them out: its cost follows the
 * slice, not the history. */
async function retainedTables(db, d, whole) {
  const removals = await triggerRemovals(db);
  return d.retain.map(r => ({ table: r.table, exact: removals.has(r.table) })).filter(({ exact }) => whole || exact);
}
export async function retainStatements(db, d, id, whole = true) {
  const out = [statement(db, "DELETE FROM rer_erasure_scope WHERE operation=? AND kind='retain'", id)];
  for (const { table, exact } of await retainedTables(db, d, whole)) {
    if (exact) {
      const { pk } = await tableKeys(db, table), key = `json_object(${pk.flatMap(c => ["'" + c.replaceAll("'", "''") + "'", quote(c)]).join(',')})`;
      out.push(statement(db, `INSERT INTO rer_erasure_scope SELECT ?,'retain',?,${key},'{}' FROM ${quote(table)}`, id, table));
      continue;
    }
    const rows = await retainedRows(db, table);
    out.push(statement(db, `INSERT INTO rer_erasure_scope SELECT ?,'retain',?,'{}',json_object('rows',count(*),'last',${rows.last}) FROM ${rows.table}`, id, table));
  }
  return out;
}
export async function retainedChecks(db, d, id, whole = true) {
  const out = [];
  for (const { table, exact } of await retainedTables(db, d, whole)) {
    if (exact) {
      const { pk } = await tableKeys(db, table);
      out.push(statement(db, `INSERT INTO rer_erasure_guard(value,retained) SELECT 1,CASE WHEN (NOT EXISTS(SELECT 1 FROM rer_erasure_scope s WHERE s.operation=? AND s.kind='retain' AND s.table_name=? AND NOT EXISTS(SELECT 1 FROM ${quote(table)} t WHERE ${pk.map(c => `t.${quote(c)} IS json_extract(s.key_json,'$.${c}')`).join(' AND ')}))) THEN 1 ELSE 0 END`, id, table));
      continue;
    }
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
