import { ToolRefusal } from '../../modules/agent-door/index.ts';
import { catalogue } from './catalogue.mjs';

type Deleting = { project: string | null; since: string };
const text = (value: unknown): value is string => typeof value === 'string';

/** Refuses a call that reaches the data a running erasure is deleting, naming
 * the project and when its erasure began. A call that names no part of that
 * project has nothing to do with it and stays open: one project's erasure never
 * closes the door for the others. An owner erasure rewrites attribution all over
 * the installation, so it still closes everything but erasure management. */
export async function nativeErasureFence(db: D1Database, name: string, args: Record<string, unknown>): Promise<false> {
 // Native erasure management returns count-only receipts and must remain
 // resumable. Other doors cannot capture a subject during its native operation.
 if (['privacy', 'erasure-resume'].includes(String(catalogue.find(tool => tool.name === name)?.route ?? ''))) return false;
 // A project is named directly, as the project to connect, in the grants a member receives, or in a resource address.
 // Otherwise `id` names a record of it: a credential, a queued delivery or notice, or a row the erasure already removed.
 // The event log holds record addresses, never record content, and shows a record's event only while that
 // record can still be read, so it names no project.
 const uri = text(args.uri) ? /^spool:\/\/projects\/([^/?#]+)/.exec(args.uri)?.[1] : undefined;
 const named = name === 'spool.events.list' ? [] : [args.project, args.projectId, args.id,
  ...Array.isArray(args.grants) ? args.grants.map(grant => grant?.project) : [], ...uri ? [decodeURIComponent(uri)] : []].filter(text);
 const deleting = await db.prepare(`WITH named AS (SELECT value FROM json_each(?))
  SELECT CASE WHEN o.entity='project' THEN json_extract(o.subject,'$.id') END AS project,o.requested_at AS since
  FROM rer_erasure_operations o WHERE o.phase='deleting' AND (o.entity='installation-owner' OR (o.entity='project' AND (
   json_extract(o.subject,'$.id') IN named
   OR EXISTS(SELECT 1 FROM rer_erasure_scope s WHERE s.operation=o.id AND s.kind='graph' AND (json_extract(s.key_json,'$.id') IN named OR json_extract(s.key_json,'$.hash') IN named))
   OR json_extract(o.subject,'$.id') IN (SELECT project FROM credentials WHERE hash IN named
    UNION ALL SELECT project FROM alert_intents WHERE id IN named UNION ALL SELECT project FROM follow_up_notices WHERE id IN named)
  ))) LIMIT 1`).bind(JSON.stringify(named)).first<Deleting>();
 if (!deleting) return false;
 if (deleting.project === null) throw new ToolRefusal('subject_erasure_in_progress', undefined, { since: deleting.since });
 throw new ToolRefusal('subject_erasure_in_progress', 'This project is being erased, so the call did not run.', { project: deleting.project, since: deleting.since, next: 'Leave this project alone and carry on with other work.' });
}

/** A project stays listed until its last row is gone; the list says it is leaving. */
export async function markErasing<T extends { id: string }>(db: D1Database, projects: T[]): Promise<(T & { erasing_since?: string })[]> {
 const leaving = (await db.prepare("SELECT json_extract(subject,'$.id') AS project,requested_at AS since FROM rer_erasure_operations WHERE entity='project' AND phase='deleting'").all<Deleting>()).results;
 return projects.map(project => {
  const since = leaving.find(item => item.project === project.id)?.since;
  return since ? { ...project, erasing_since: since } : project;
 });
}
