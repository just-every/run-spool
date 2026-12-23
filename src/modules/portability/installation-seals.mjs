import { sealGuards } from '../dependencies/installation-seals/registry.mjs';
import { readSealRegistry } from './seal-inventory.mjs';
import { schemaSQL } from './schema-identity.mjs';
import { all, quote, statement } from './storage.mjs';

// The installation-key rotation controller's write fences are installation-local,
// like its two rer_installation_* tables. Only its exact definition is exempt
// from the archive schema identity; any other trigger, including a changed one
// with the same name, remains schema evidence.
const guardName = /^rer_seal\$([a-z][a-z0-9_]{0,62})\$([a-z][a-z0-9_]{0,62})\$[01]$/;
export function sealGuardObject({ name, type, table, sql }) {
  const match = type === 'trigger' && typeof sql === 'string' && guardName.exec(name);
  if (!match || match[1] !== table) return false;
  const expected = sealGuards({ table, column: match[2] }).find(guard => guard.name === name);
  try { return schemaSQL(sql) === schemaSQL(expected.sql); } catch { return false; }
}

// Same envelope shape as the write fence: the key ID is the 43-character tail.
const keyId = column => `CASE WHEN typeof(${column})='text' AND substr(${column},-44,1)='.' AND
  length(${column})-length(replace(${column},'.',''))=2 AND substr(${column},-43) NOT GLOB '*[^A-Za-z0-9_-]*'
  THEN substr(${column},-43) END`;

/** Compare staged envelope tags with destination verification. Only rotation or
 * reopen authenticates values. Archive column hints never authorize a write. */
export async function sealedRowsToReopen(db, {targets, copies, manifest, declaredSeals}, config) {
  const registered = await readSealRegistry(db);
  const stores = new Map();
  const add = (table, column, kid = null) => stores.set(table + '.' + column, {table, column, kid});
  for (const {table, column} of manifest.installationSealColumns ?? []) add(table, column);
  for (const {table, column} of declaredSeals ?? []) add(table, column);
  for (const {table, column} of config.installationSeals ?? []) add(table, column);
  for (const {table_name, cipher_column, verified_kid} of registered ?? []) add(table_name, cipher_column, verified_kid);

  const reopen = [];
  for (const {table, column, kid} of stores.values()) {
    const target = targets.find(t => t.name === table);
    if (!target?.columns.some(c => c.name === column) || config.secretColumns[table]?.includes(column)) continue;
    const groups = await all(db, `SELECT ${keyId(quote(column))} AS kid,count(*) AS n FROM ${quote(copies[table])} GROUP BY 1 ORDER BY 1`);
    const stale = groups.filter(group => group.kid === null || group.kid !== kid);
    if (stale.length) reopen.push({table, column, verifiedKeyId:kid,
      rows:stale.reduce((sum, group) => sum + group.n, 0), untagged:stale.find(group => group.kid === null)?.n ?? 0,
      keyIds:Object.fromEntries(stale.filter(group => group.kid !== null).map(group => [group.kid, group.n]))});
  }
  // Older archives have no column inventory. With no local evidence either,
  // a successful row transfer says nothing about the readability of factors.
  const unknown = !registered && !declaredSeals && !config.installationSeals && !manifest.installationSealColumns &&
    manifest.tables.some(t => t.count > 0 && Object.hasOwn(copies,t.name));
  return {...(reopen.length ? {installationKeyReopen:reopen} : {}),
    ...(unknown ? {installationKeyInventoryUnknown:true} : {})};
}

// Only a destination registry row with an existing verification marker can
// require invalidation. A fresh restore neither creates nor imports a registry.
export const unverifySealedColumns = (db, reopen = []) => reopen.filter(row => row.verifiedKeyId !== null).map(({table, column}) =>
  statement(db, 'UPDATE rer_installation_sealed_columns SET verified_kid=NULL WHERE table_name=? AND cipher_column=?', table, column));

export function sealedRowsLine(reopen = [], invocation = 'rer', inventoryUnknown = false) {
  if (!reopen.length && !inventoryUnknown) return undefined;
  const lines = reopen.map(({ table, column, rows, untagged, keyIds, verifiedKeyId }) => {
    const groups = Object.entries(keyIds ?? {}).map(([id, count]) => `${count} with key ID ${id}`);
    if (untagged) groups.push(`${untagged} without a recognized key ID`);
    const values = `${rows} restored ${table}.${column} value${rows === 1 ? '' : 's'} (${groups.join(', ')})`;
    return verifiedKeyId ? `${values} need a key other than the verified installation key ${verifiedKeyId} or have no recognized key ID.`
      : `Readability under the current installation key is unverified for ${values}.`;
  });
  if (inventoryUnknown) lines.push('The restore has no inventory of installation-sealed columns. Readability of any restored factors is unverified.');
  lines.push(`Check the restored factors with the edition's native reader. Keep the deployment's private key custody. If any restored values need an older key, run ${invocation} deploy --reopen-installation-key KID with a retained retired key ID. Reopen checks all retained keys, including for untagged values. If another required key is missing, restore its private custody and repeat the same command. Earlier pages may already have been resealed.`);
  return lines.join('\n');
}
