import { deferredAgentMaintenance } from '../agent-door/read-projection';
import { tombstone } from '../../modules/portability/journal.mjs';
import type { D1Database as ImportDatabase } from '../../modules/import-kit/src/d1/types';
import { scrub } from '../privacy';
import { BASE32, base32Sql, importedPrefixBase, prefixBase } from './format';

const s = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);
/** The next number becomes this issue's short ID unless an ID already resolves to it.
 * A merged-away issue that captures again therefore gets a fresh ID; numbers never repeat. */
export function assignShortId(db: D1Database, project: string, issue: string, time: number) {
 return [
  s(db, `INSERT INTO issue_short_ids(short_id,project,issue,assigned,number,created) SELECT p.prefix||'-'||${base32Sql('p.next')},p.project,?,?,p.next,? FROM short_id_prefixes p
   WHERE p.project=? AND EXISTS(SELECT 1 FROM issues WHERE id=? AND project=?) AND NOT EXISTS(SELECT 1 FROM issue_short_ids WHERE project=? AND issue=?)`, issue, issue, time, project, issue, project, project, issue),
  s(db, 'UPDATE short_id_prefixes SET next=next+1 WHERE project=? AND changes()=1', project),
 ];
}
/** An erased project's prefix stays retired: its portability tombstone remains. */
const prefixTombstone = (source: string, prefix: string) => tombstone(source, 'short_id_prefixes', { prefix });
async function retired(db: D1Database, prefix: string) {
 const sources = (await db.prepare('SELECT DISTINCT source FROM rer_portability_journal').all<{ source: string }>()).results;
 if (!sources.length) return false;
 const hashes = await Promise.all(sources.map(({ source }) => prefixTombstone(source, prefix)));
 return !!await db.prepare('SELECT 1 FROM rer_portability_journal WHERE tombstone IN (SELECT value FROM json_each(?)) LIMIT 1').bind(JSON.stringify(hashes)).first();
}

/** Check a bounded set of candidates on the import door's metered database. */
async function retiredPrefixes(db: ImportDatabase, prefixes: string[]): Promise<Set<string>> {
 const retired = new Set<string>();
 if (!prefixes.length) return retired;
 let after: string | null = null;
 for (;;) {
  // Seek the next source through the journal key, even when a single origin
  // has many tombstones. Only the selected prefix/source pairs are hashed.
  const {results: sources}: {results: {source: string}[]} = await db.prepare(`WITH RECURSIVE origins(source, n) AS (
   SELECT (SELECT source FROM rer_portability_journal ${after === null ? '' : 'WHERE source>?'} ORDER BY source LIMIT 1),1
   UNION ALL SELECT (SELECT source FROM rer_portability_journal WHERE source>origins.source ORDER BY source LIMIT 1),n+1
   FROM origins WHERE source IS NOT NULL AND n<16
  ) SELECT source FROM origins WHERE source IS NOT NULL ORDER BY source`).bind(...after === null ? [] : [after]).all<{source: string}>();
  if (!sources.length) return retired;
  const available = prefixes.filter(prefix => !retired.has(prefix));
  for (let start = 0; start < available.length; start += 128) {
   const pairs = await Promise.all(available.slice(start,start+128).flatMap(prefix => sources.map(async ({source}) =>
    [prefix, source, await prefixTombstone(source, prefix)])));
   const {results} = await db.prepare(`SELECT DISTINCT json_extract(p.value,'$[0]') AS prefix FROM json_each(?) p
    CROSS JOIN rer_portability_journal j ON j.source=json_extract(p.value,'$[1]') AND j.tombstone=json_extract(p.value,'$[2]')`)
    .bind(JSON.stringify(pairs)).all<{prefix:string}>();
   for (const {prefix} of results) retired.add(prefix);
  }
  if (sources.length < 16 || retired.size === prefixes.length) return retired;
  after = sources.at(-1)!.source;
 }
}
/** Projects without a prefix, and imported ones whose prefix still repeats their identifier. */
export const unnamedSql = {
 columns: `p.id,p.created,p.name,s.prefix,json_extract(m.source,'$.project') source,json_extract(m.source,'$.vendor') vendor`,
 joins: `LEFT JOIN short_id_prefixes s ON s.project=p.id LEFT JOIN sentry_import_targets m ON m.kind='project' AND m.id=p.id`,
 where: `(s.prefix IS NULL OR substr(s.prefix||'_',1,length(p.id)+1)=upper(p.id)||'_' AND json_extract(m.source,'$.project') IS NOT NULL)`,
};
export type Unnamed = { id: string; created: number; name: string; prefix: string | null; source: string | null; vendor: string | null };
const importedBase = (row: Unnamed) => row.source === null ? prefixBase(row.id)
 : importedPrefixBase(row.id, row.name, row.vendor === null && scrub(row.source) === row.source ? row.source : '');
/** Prefixes for many projects, in their order. Sentry numbers issues by project slug, and an imported
 * issue keeps answering to that number, so no imported project takes a prefix Sentry uses. */
export async function choosePrefixes(db: ImportDatabase, projects: Unnamed[], base = importedBase) {
 const waiting = new Map<string, string[]>(), tried = new Map<string, number>(), chosen: { id: string; prefix: string; prior: string | null }[] = [], held = new Set<string>();
 const priors = new Map(projects.map(row => [row.id, row.prefix]));
 for (const row of projects) {
  const name = base(row);
  if (row.prefix === null || name !== prefixBase(row.id)) waiting.set(name, [...waiting.get(name) ?? [], row.id]);
 }
 if (waiting.size && base === importedBase && projects.some(row => row.source !== null)) {
  const { results } = await db.prepare(`SELECT json_extract(source,'$.project') slug FROM sentry_import_targets
    WHERE kind='project' AND json_extract(source,'$.vendor') IS NULL AND json_extract(source,'$.project') IS NOT NULL
   UNION SELECT rtrim(rtrim(json_extract(m.source,'$.shortId'),'${BASE32}'),'-') FROM json_each(?) p CROSS JOIN issues i ON i.project=p.value
    JOIN sentry_import_targets m ON m.kind='issue' AND m.id=i.id WHERE json_extract(m.source,'$.shortId') IS NOT NULL`)
   .bind(JSON.stringify([...waiting.values()].flat())).all<{ slug: string }>();
  for (const { slug } of results) held.add(slug.toUpperCase()).add(prefixBase(slug));
 }
 while (waiting.size) {
  const round = [...waiting].map(([name, ids]) => {
   const from = tried.get(name) ?? 0;
   tried.set(name, from + ids.length);
   return { name, ids, prefixes: ids.map((_, index) => from + index ? `${name}_${from + index + 1}` : name) };
  });
  const candidates = round.flatMap(row => row.prefixes).filter(prefix => !held.has(prefix));
  const { results } = await db.prepare(`SELECT s.prefix FROM json_each(?) c CROSS JOIN short_id_prefixes s ON s.prefix=c.value`).bind(JSON.stringify(candidates)).all<{ prefix: string }>();
  const live = new Set(results.map(row => row.prefix)), free = candidates.filter(prefix => !live.has(prefix)), gone = await retiredPrefixes(db, free);
  const usable = new Set(free.filter(prefix => !gone.has(prefix)));
  for (const { name, ids, prefixes } of round) {
   for (const prefix of prefixes) if (usable.has(prefix)) { const id = ids.shift()!; chosen.push({ id, prefix, prior: priors.get(id)! }); }
   if (!ids.length) waiting.delete(name);
  }
 }
 return chosen;
}
/** A new project's prefix: its base, else `<base>_2`, `<base>_3`… never a live or retired one. */
export async function projectPrefix(db: D1Database, project: string) {
 const base = prefixBase(project);
 for (let n = 1; ; n++) {
  const prefix = n === 1 ? base : `${base}_${n}`;
  if (!await db.prepare('SELECT 1 FROM short_id_prefixes WHERE prefix=?').bind(prefix).first() && !await retired(db, prefix)) return prefix;
 }
}
export const prefixStatement = (db: D1Database, prefix: string, project: string, time: number) =>
 s(db, 'INSERT INTO short_id_prefixes(prefix,project,next,created) SELECT ?,?,1,? WHERE NOT EXISTS(SELECT 1 FROM short_id_prefixes WHERE prefix=? OR project=?)', prefix, project, time, prefix, project);

/** Restored, imported and demo issues arrive without short IDs. Projects take a
 * prefix in creation order and issues a number in first-seen order, exactly as
 * migration 0059 numbered existing data, so a restore of an older archive yields
 * the IDs its upgraded source holds. Rows of issues an import undo removed go.
 * An imported project's prefix comes from its name; one that still repeats its
 * identifier changes here for later issues, and the IDs already given stay. */
export async function ensureShortIds(db: D1Database, project?: string, restored = false) {
 // An erasure deletes in several steps; never give a project being erased a new prefix or ID.
 if (await db.prepare("SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete' LIMIT 1").first()) return;
 const scope = project === undefined ? '' : ' AND i.project=?', args = project === undefined ? [] : [project];
 const [projects, missing, dangling] = await db.batch<any>([
  db.prepare(`SELECT ${unnamedSql.columns} FROM projects p ${unnamedSql.joins} WHERE ${restored ? 's.prefix IS NULL' : unnamedSql.where}${project === undefined ? '' : ' AND p.id=?'} ORDER BY p.created,p.id`).bind(...args),
  db.prepare(`SELECT 1 FROM issues i WHERE NOT EXISTS(SELECT 1 FROM issue_short_ids s WHERE s.project=i.project AND s.assigned=i.id)${scope} LIMIT 1`).bind(...args),
  db.prepare('SELECT 1 FROM issue_short_ids s WHERE NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=s.assigned AND i.project=s.project) LIMIT 1'),
 ]);
 if (!projects.results.length && !missing.results.length && !dangling.results.length) return;
 if (await deferredAgentMaintenance(db)) return;
 const unnamed = projects.results as Unnamed[], created = new Map(unnamed.map(row => [row.id, row.created]));
 const prefixes = await choosePrefixes(db, unnamed, restored ? row => prefixBase(row.id) : undefined);
 if (!prefixes.length && !missing.results.length && !dangling.results.length) return;
 await db.batch([
  ...prefixes.map(({ id, prefix, prior }) => prior === null ? prefixStatement(db, prefix, id, created.get(id)!)
   : s(db, `UPDATE short_id_prefixes SET prefix=? WHERE project=? AND prefix=? AND NOT EXISTS(SELECT 1 FROM short_id_prefixes WHERE prefix=?)
    AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase<>'complete')`, prefix, id, prior, prefix)),
  s(db, 'DELETE FROM issue_short_id_moves WHERE short_id IN (SELECT short_id FROM issue_short_ids s WHERE NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=s.assigned AND i.project=s.project))'),
  s(db, 'DELETE FROM issue_short_ids WHERE NOT EXISTS(SELECT 1 FROM issues i WHERE i.id=issue_short_ids.assigned AND i.project=issue_short_ids.project)'),
  s(db, 'DELETE FROM short_id_prefixes WHERE NOT EXISTS(SELECT 1 FROM projects WHERE id=short_id_prefixes.project)'),
  s(db, `INSERT INTO issue_short_ids(short_id,project,issue,assigned,number,created)
   SELECT p.prefix||'-'||${base32Sql('p.next+m.n-1')},m.project,m.id,m.id,p.next+m.n-1,m.first_seen FROM (
    SELECT i.id,i.project,i.first_seen,ROW_NUMBER() OVER (PARTITION BY i.project ORDER BY i.first_seen,i.id) n FROM issues i
    WHERE NOT EXISTS(SELECT 1 FROM issue_short_ids s WHERE s.project=i.project AND s.assigned=i.id)${scope}) m JOIN short_id_prefixes p ON p.project=m.project`, ...args),
  s(db, 'UPDATE short_id_prefixes SET next=MAX(next,COALESCE((SELECT MAX(number) FROM issue_short_ids WHERE project=short_id_prefixes.project),0)+1)'),
 ]);
}
