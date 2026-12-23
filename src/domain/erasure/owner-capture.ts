import { canonical, hash, scrub } from '../privacy';
import { validateMap } from '../artifacts';
import { packMap, packedMapPrefix, readMap } from '../source-map-payload';
import { repairLink } from '../repairs/input';

// Only content columns are rewritten. Keys, grouping inputs and immutable
// import custody cannot be silently changed or dropped with a neighbour's data.
export const ownerCaptureColumns: Record<string, string[]> = {
 issue_suppressions:['reason'],issue_comments:['body'],issue_activity:['detail'],
 spool_reporting_items: ['name','author'], spool_reporting_widgets: ['name','config'], spool_reporting_shares: ['target'],
 spool_team_digest_settings: ['team'], spool_team_snoozes: ['team','target'], spool_team_mail: ['team','body'],
 spool_organizations: ['name'], spool_project_teams: ['team'], spool_service_accounts: ['name'],
 suspect_decisions: ['note'],
 feedback: ['message'],
 projects: ['name'], issues: ['title'], events: ['payload','diagnostic'], artifacts: ['payload'],
 spool_native_audit_actors:['actor','approvers'],spool_agent_operations:['actor','approvers'],spool_agent_custody:['principal','actor'],spool_erasure_agents:['principal','actor'],
 alert_mail_jobs:['message','agent_attribution'],
 repairs: ['recorded_by','note','exercise_note','link'], repair_checks: ['name','note'], alerts: ['payload'],
 alert_rules: ['name'], rer_mail_development_outbox: ['message'],
 reproducers: ['spec'], reproducer_runs: ['observation','checks'], fix_workflows: ['grant_spec'], fix_receipts: ['detail'],
 // TEAM-004: a cited commit's author is matched like any captured value, as whole tokens.
 commits: ['author_name','author_email','message'],
 // SRC-003: free text a CI job sent with a release or a deploy.
 sentry_releases: ['url'], sentry_deploys: ['name','url'],
};
const jsonColumns = new Set(['agent_attribution','outcome','actor','approvers','principal','row','evidence','saved','approvals','result','event','payload','diagnostic','spec','observation','checks','grant_spec','detail','config']);
const jsonColumn = (table: string, column: string) => jsonColumns.has(column) || table === 'rer_mail_development_outbox' && column === 'message';
const quote = (name: string) => '"' + name.replaceAll('"','""') + '"';
const contains = (value: unknown, needles: string[]) => typeof value === 'string' && needles.some(needle => value.includes(needle));
const containsValue = (value: any, needles: string[]): boolean => typeof value==='string' ? contains(value,needles) : Array.isArray(value) ? value.some(item=>containsValue(item,needles)) : !!value && typeof value==='object' && Object.entries(value).some(([key,item])=>contains(key,needles)||containsValue(item,needles));
export const sqlQuote = quote;
/** The columns of many tables in one D1 call: a hosted request may make 1,000. */
export async function tableColumns(db: D1Database, tables: string[]) {
 type Column = { owner: string; name: string; type: string; pk: number };
 const rows: Column[] = (await db.prepare('SELECT t.value AS owner,c.name,c.type,c.pk FROM json_each(?) t JOIN pragma_table_info(t.value) c ORDER BY t.key,c.cid').bind(JSON.stringify(tables)).all<Column>()).results;
 return (table: string): Column[] => rows.filter(row => row.owner === table);
}
export type CaptureChange = { table: string; key: Record<string,unknown>; before: Record<string,unknown>; after: Record<string,unknown> };
export async function ownerIdentifiers(db: D1Database, id: string) {
 const owner = await db.prepare('SELECT id,email,display_name FROM oa_operators WHERE id=?').bind(id).first<any>();
 if (!owner) throw new Error('subject_not_found');
 const identities = (await db.prepare('SELECT subject FROM oa_external_identities WHERE operator_id=?').bind(id).all<any>()).results;
 const remembered=(await db.prepare(`SELECT json_extract(s.row_json,'$.subject') AS subject FROM rer_erasure_scope s JOIN rer_erasure_operations o ON o.id=s.operation WHERE o.entity='installation-owner' AND json_extract(o.subject,'$.id')=? AND s.kind='graph' AND s.table_name='oa_external_identities'`).bind(id).all<any>()).results;
 return [...new Set([owner.id,owner.email,owner.display_name,...owner.email?['@'+owner.email.split('@')[0]]:[],...identities.map(row => row.subject),...remembered.map(row=>row.subject)].filter(Boolean))] as string[];
}
// An identifier is the owner's only as a whole token: the characters around it must not continue a word, address or
// identifier ("Sam." or "Sam:", but not "Sample", nor an address that ends a longer address). One found inside a longer
// token cannot be told apart from other people's text, so it holds the plan instead of being rewritten. Longer needles
// go first, so a display name inside the owner's own address is erased with that address.
const continuesBefore = /(?:[\p{L}\p{M}\p{N}_]|[\p{L}\p{M}\p{N}_][.+@-])$/u, continuesAfter = /^(?:[\p{L}\p{M}\p{N}_]|[.+@-][\p{L}\p{M}\p{N}_])/u;
function redactText(text: string, needles: string[]) {
 return [...needles].sort((a,b) => b.length-a.length).reduce((value, needle) => {
  for (let at = value.indexOf(needle); at >= 0; at = value.indexOf(needle, at + needle.length))
   if (continuesBefore.test(value.slice(Math.max(0,at-3),at)) || continuesAfter.test(value.slice(at+needle.length,at+needle.length+3))) throw new Error('identifier_inside_longer_token');
  return value.replaceAll(needle, '[erased]');
 }, text);
}
function replace(value: any, needles: string[]): any {
 if (typeof value === 'string') return redactText(value, needles);
 if (Array.isArray(value)) return value.map(item => replace(item, needles));
 if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => {
  if (contains(key, needles)) throw new Error('identifier_in_structural_key');
  return [key, replace(item, needles)];
 }));
 return value;
}
// Maps are read a few megabytes at a time: one D1 result cannot carry them all.
async function* captureRows(db: D1Database, table: string): AsyncGenerator<any> {
 if (table !== 'artifacts') { yield* (await db.prepare(`SELECT * FROM ${quote(table)}`).all<any>()).results; return; }
 const sizes = (await db.prepare('SELECT rowid AS at,length(CAST(payload AS BLOB)) AS size FROM artifacts ORDER BY rowid').all<{at:number;size:number}>()).results;
 for (let from = 0, to = 0; from < sizes.length; from = to) {
  for (let size = 0; to < sizes.length && (to === from || size + sizes[to]!.size <= 8_000_000); to++) size += sizes[to]!.size;
  yield* (await db.prepare('SELECT * FROM artifacts WHERE rowid BETWEEN ? AND ? ORDER BY rowid').bind(sizes[from]!.at, sizes[to-1]!.at).all<any>()).results;
 }
}
const redactMap = (map: any, needles: string[]) => validateMap(JSON.parse(canonical(replace(map, needles))));
/** SQL cannot look inside a packed map. The final batch, which may itself rewrite one, admits only the digests
 * these maps have once redacted. */
export async function packedMapGuard(db: D1Database, needles: string[]) {
 const clean: string[] = [];
 for await (const row of captureRows(db,'artifacts')) try {
  const map = await readMap(row.payload);
  if (containsValue(map,needles)) clean.push(await hash(redactMap(map,needles)));
  else if (row.payload.startsWith(packedMapPrefix)) clean.push(await hash(canonical(map)));
 } catch { /* Not listed, so the batch refuses it. */ }
 return {sql:'NOT EXISTS(SELECT 1 FROM artifacts WHERE substr(payload,1,?)=? AND digest NOT IN (SELECT value FROM json_each(?)))',values:[packedMapPrefix.length,packedMapPrefix,JSON.stringify(clean)]};
}
export async function capturePlan(db: D1Database, needles: string[]) {
 const changes: CaptureChange[] = [], counts: Record<string,number> = {}, found = new Set<unknown>();
 let hold: string | null = needles.some(needle=>'[erased]'.includes(needle))?'identifier_collides_with_redaction_marker':null;
 const schema = await tableColumns(db, Object.keys(ownerCaptureColumns));
 for (const [table, columns] of Object.entries(ownerCaptureColumns)) {
  const keys = schema(table).filter(row => row.pk).sort((a,b) => a.pk-b.pk).map(row => row.name);
  for await (const row of captureRows(db,table)) {
   // Authored judgments and sponsored services leave through the owner graph.
   // Only retained records need content redaction here.
   if ((table === 'suspect_decisions' && row.operator_id === needles[0]) || (table === 'spool_service_accounts' && row.sponsor === needles[0])) continue;
   if(Object.entries(row).some(([column,value])=>!columns.includes(column) && contains(value,needles)))hold='identifier_in_structural_key';
   const after: Record<string,unknown> = {}, before: Record<string,unknown> = {};
   for (const column of columns) {
    // The relational owner declaration clears this pointer; do not turn it
    // into free text or hold a supported authored definition.
    if (table==='spool_reporting_items' && column==='author' && row.author===needles[0]) continue;
    if (typeof row[column] !== 'string') continue;
    let value: any;
    try { value = table === 'artifacts' ? await readMap(row[column]) : jsonColumn(table,column) ? JSON.parse(row[column]) : row[column]; } catch { hold = 'unreadable_captured_content'; continue; }
    if (!containsValue(value, needles)) continue;
    const held = needles.filter(needle => containsValue(value, [needle]));
    try {
     if (table === 'events' && column === 'payload') {
      const {message, breadcrumbs, ...structural} = value;
      if (containsValue(structural, needles)) throw new Error('identifier_in_event_grouping_or_identity');
      value = {...value, message: replace(message,needles), breadcrumbs: replace(breadcrumbs,needles)};
     } else if (table !== 'artifacts') value = replace(value, needles);
     let encoded = table === 'artifacts' ? redactMap(value, needles) : jsonColumn(table,column) ? JSON.stringify(value) : value;
     if (table === 'feedback') encoded = scrub(encoded);
     if (table === 'repairs' && column === 'link') encoded = repairLink(encoded);
     // The digest covers a map's payload, which is too long to bind twice.
     if (table === 'artifacts') after[column] = await packMap(encoded);
     else { before[column] = row[column]; after[column] = encoded; }
     if (table === 'artifacts' || table === 'events' && column === 'payload') { before.digest = row.digest; after.digest = await hash(encoded); }
     for (const needle of held) found.add(needle);
    } catch (error) { hold = error instanceof Error ? error.message : 'unsupported_captured_content'; }
   }
   if (Object.keys(after).length) {
    changes.push({table,key:Object.fromEntries(keys.map(key => [key,row[key]])),before,after});
    counts[table] = (counts[table] ?? 0) + 1;
   }
  }
 }
 return { changes, counts, found, hold, hash: await hash(canonical(changes)) };
}
export function captureStatements(db: D1Database, changes: CaptureChange[]) {
 return changes.flatMap(({table,key,before,after}) => {
  const match = Object.keys({...key,...before}).map(column => `${quote(column)} IS ?`).join(' AND ');
  const values = Object.values({...key,...before});
  return [
   db.prepare(`INSERT INTO rer_erasure_guard(value,scope) SELECT 1,CASE WHEN EXISTS(SELECT 1 FROM ${quote(table)} WHERE ${match}) THEN 1 ELSE 0 END`).bind(...values as any[]),
   db.prepare(`UPDATE ${quote(table)} SET ${Object.keys(after).map(column => `${quote(column)}=?`).join(',')} WHERE ${match}`).bind(...Object.values(after) as any[],...values as any[]),
  ];
 });
}
