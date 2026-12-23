import { all, statement } from './storage.mjs';

const identifier = value => typeof value === 'string' && /^[a-z][a-z0-9_]{0,62}$/.test(value);
const columnKey = ({ table, column }) => table + '.' + column;

function includedColumns(tables, excludedColumns) {
  return new Map(tables.map(({ name, columns }) => {
    const secret = excludedColumns?.[name];
    const omitted = new Set(Array.isArray(secret) ? secret : []);
    return [name, new Set(columns.filter(column => column && !column.generated && !omitted.has(column.name)).map(column => column.name))];
  }));
}

function includedSealColumn({ table, column }, included) {
  return identifier(table) && identifier(column) && !/^(?:sqlite_|rer_)/.test(table)
    && included.get(table)?.has(column);
}

export async function readSealRegistry(db) {
  const registry = await statement(db, "SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='rer_installation_sealed_columns'").first();
  if (!registry) return undefined;
  return all(db, 'SELECT table_name,cipher_column,verified_kid FROM rer_installation_sealed_columns ORDER BY table_name,cipher_column');
}

export async function sourceSealColumns(db, config, tables) {
  const registry = await readSealRegistry(db);
  if (registry === undefined && config.installationSeals === undefined) return undefined;
  const included = includedColumns(tables, config.secretColumns), stores = new Map();
  const candidates = [...(config.installationSeals ?? []),
    ...(registry ?? []).map(({ table_name, cipher_column }) => ({ table: table_name, column: cipher_column }))];
  for (const { table, column } of candidates) {
    const location = { table, column };
    if (includedSealColumn(location, included)) stores.set(columnKey(location), location);
  }
  return [...stores.keys()].sort().map(key => stores.get(key));
}

export function validSealColumns(columns, tables, excludedColumns) {
  if (!Array.isArray(columns)) return false;
  if (!columns.length) return true;
  const included = includedColumns(tables, excludedColumns), seen = new Set();
  for (const location of columns) {
    if (!location || ![Object.prototype, null].includes(Object.getPrototypeOf(location))) return false;
    const fields = Object.keys(location);
    if (fields.length !== 2 || !fields.includes('table') || !fields.includes('column') || !includedSealColumn(location, included)) return false;
    const key = columnKey(location);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}
