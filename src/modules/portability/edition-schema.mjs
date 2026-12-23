import { insist } from './storage.mjs';
import { sealGuardObject } from './installation-seals.mjs';
import { sha256 } from './hash.mjs';
import { runtimeTableDefinitions } from './runtime-tables.mjs';
import { editionSchemaMismatch } from './edition-schema-error.mjs';

// Use the same SQLite projection when taking the measurement and when checking
// it inside a write batch. Include excluded edition tables and every explicit
// behavioral object, including the installation-local seal guards.
// The runners own migration ledgers. Only exact definitions of Base's optional
// tables and the transfer service's active copies are omitted by this query.
const definitions = `WITH copies(name) AS (
  SELECT 'rer_portability_' || CASE j.kind WHEN 'import' THEN 'stage' WHEN 'export' THEN 'snap' END
    || '_' || replace(j.id,'-','') || '_' || t.key
  FROM rer_portability_jobs j, json_each(j.metadata,
    CASE j.kind WHEN 'import' THEN '$.targets' WHEN 'export' THEN '$.manifest.tables' END) t
  WHERE (j.kind='export' AND j.phase IN ('building','complete'))
     OR (j.kind='import' AND j.phase IN ('staging','applying'))
)
SELECT json_group_array(json_array(type,name,tbl_name,sql)) AS ddl FROM (
  SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL
  AND lower(name) NOT GLOB 'sqlite_*' AND lower(name) NOT GLOB '_cf_*'
  AND (type <> 'table' OR (name NOT IN (
    'd1_migrations','rer_migrations','_rer_deploy_migrations','_rer_portability_migrations'
  ) AND NOT EXISTS (SELECT 1 FROM json_each(?) runtime
    WHERE runtime.key=sqlite_master.name AND runtime.value=sqlite_master.sql)
    AND name NOT IN (SELECT name FROM copies UNION ALL SELECT name || '_meta' FROM copies)))
  ORDER BY name,type)`;

async function readDefinitions(db) {
  const row = await db.prepare(definitions).bind(runtimeTableDefinitions).first();
  return row.ddl;
}

// Rotation installs write fences after migration. Remove recognized fences only
// for the migration fingerprint. The batch still compares the complete stored
// tuples, so adding, removing or modifying a fence after this read refuses.
function editionIdentity(ddl) {
  const objects = JSON.parse(ddl);
  const edition = objects.filter(([type, name, table, sql]) => !sealGuardObject({type, name, table, sql}));
  return sha256(edition.length === objects.length ? ddl : JSON.stringify(edition));
}

/** Measure a trusted, independently migrated edition database at build time. */
export async function editionSchemaIdentity(db) {
  return editionIdentity(await readDefinitions(db));
}

/** SQLite evaluates only the selected CASE branch. An invalid JSON path aborts
 * the whole write batch independently of any mutable destination trigger. */
export async function editionSchemaGuards(db, config) {
  if (config.editionSchema === undefined) return [];
  const observed = await readDefinitions(db);
  insist(await editionIdentity(observed) === config.editionSchema, editionSchemaMismatch, 409);
  return [db.prepare(`SELECT CASE WHEN (${definitions}) IS ? THEN 1 ELSE json_extract('{}', '${editionSchemaMismatch}') END`)
    .bind(runtimeTableDefinitions, observed)];
}
