import { sealRegistryDefinitions } from '../dependencies/installation-seals/registry.mjs';

// Installation-local tables created on demand. The edition guard recognizes the
// same definitions that the owning services use to create each table.
export const firstRun = `CREATE TABLE IF NOT EXISTS rer_first_run (hash TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)`;
export const firstRunRows = `CREATE TABLE IF NOT EXISTS rer_first_run_rows (
 run TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, fingerprints TEXT NOT NULL, PRIMARY KEY(run, name))`;
export const importLeases = `CREATE TABLE IF NOT EXISTS rer_portability_import_leases (
    job TEXT PRIMARY KEY REFERENCES rer_portability_jobs(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL, holder TEXT
  )`;
export const objectInventory = `CREATE TABLE IF NOT EXISTS rer_portability_object_inventory(job TEXT NOT NULL REFERENCES rer_portability_jobs(id) ON DELETE CASCADE, chunk INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(job,chunk))`;
export const recoveryAudit = `CREATE TABLE IF NOT EXISTS rer_portability_recovery_audit (id TEXT PRIMARY KEY, recorded_at TEXT NOT NULL, details TEXT NOT NULL)`;

// SQLite omits IF NOT EXISTS from the stored CREATE statement. Keep every other
// byte so a new column, changed constraint or attached object remains visible.
const optionalTables = Object.fromEntries(
  [firstRun, firstRunRows, importLeases, objectInventory, recoveryAudit].map(create => {
    const name = /^CREATE TABLE IF NOT EXISTS (\w+)/.exec(create)[1];
    return [name, create.replace(' IF NOT EXISTS', '')];
  })
);
export const runtimeTableDefinitions = JSON.stringify({...optionalTables, ...sealRegistryDefinitions});
