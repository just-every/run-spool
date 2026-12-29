type Evidence = {
 id: string;
 created: number;
 last_received: number | null;
 outcome_minute: number | null;
 filtered: number;
 accepted: number;
 history: number;
};

const day = 86400000;
const checkRelay = 'In Capture, check the website’s exact origin and connect its error relay to this project if needed. Keep the ingest key private and send no test event.';

function intake(row: Evidence | undefined, now: number) {
 if (!row || !Number.isSafeInteger(row.created) || row.created > now) return {status:'unavailable', why:'Could not read intake evidence.', next:'Retry spool.projects.list.'};
 const {last_received, outcome_minute} = row;
 if (last_received !== null && last_received >= now-day) return {status:'received', last_received};
 if (last_received !== null && (outcome_minute === null || outcome_minute < now-day))
  return {status:'quiet', last_received, why:'An earlier live error is retained. None is retained from the last 24 hours.'};
 if (last_received === null && row.accepted)
  return {status:'not_retained', why:'Live errors were accepted, but none remain. History may have been erased or expired.'};
 if (row.filtered) return {status:'filtered', outcome_minute, last_received, why:'Intake recorded a filtered request.',
  next:'Check the website’s allowed origin and the project’s inbound filters.'};
 if (outcome_minute !== null) return {status:'other_receipts', outcome_minute, last_received,
  why:'Intake recorded activity, but no live error is retained from the last 24 hours.',
  next:'Check spool.outcomes.read for recent refusals and drops.'};
 if (row.history) return {status:'history_only', why:'Project history exists, but no live error is retained. Earlier intake is uncertain.'};
 // Only a new project fits entirely inside the ordinary outcomes window.
 if (row.created < now-day) return {status:'unknown',
  why:'No error or intake receipt is on record. This project predates the 24-hour window. Earlier intake is unknown.', next:checkRelay};
 return {status:'no_intake', why:'No error events or intake receipts recorded since this project was created.', next:checkRelay};
}

/** One read for the authorized list. Seek the last live receipt and last counter
 * minute independently. Imported events and missing history cannot prove intake. */
export async function withProjectIntake<T extends {id:string; erasing_since?:string}>(db:D1Database, projects:T[]) {
 const ids = projects.filter(p => !p.erasing_since).map(p => p.id);
 if (!ids.length) return projects;
 let rows: Map<string, Evidence>;
 try {
  const evidence = await db.prepare(`WITH latest AS MATERIALIZED (
   SELECT p.id,p.created,
    (SELECT MAX(received) FROM events WHERE project=p.id AND historical=0) last_received,
    (SELECT MAX(window) FROM outcomes WHERE project=p.id) outcome_minute
   FROM json_each(?) allowed CROSS JOIN projects p ON p.id=allowed.value
  )
  SELECT l.*,
   EXISTS(SELECT 1 FROM outcomes WHERE project=l.id AND window=l.outcome_minute AND reason='filtered' AND count>0) filtered,
   (EXISTS(SELECT 1 FROM outcomes WHERE project=l.id AND window=l.outcome_minute AND reason='accepted' AND count>0)
    OR EXISTS(SELECT 1 FROM capture_sources WHERE project=l.id AND count>0)
    OR EXISTS(SELECT 1 FROM audit WHERE project=l.id AND kind='capture_history_started')) accepted,
   (EXISTS(SELECT 1 FROM issues WHERE project=l.id)
    OR EXISTS(SELECT 1 FROM events WHERE project=l.id)
    OR EXISTS(SELECT 1 FROM audit WHERE project=l.id AND kind='retention_gap')
    OR EXISTS(SELECT 1 FROM sentry_import_targets WHERE kind='project' AND id=l.id)) history
  FROM latest l`).bind(JSON.stringify(ids)).all<Evidence>();
  rows = new Map(evidence.results.map(row => [row.id, row]));
 } catch {
  // Keep the authorized list and its alert warnings. Missing evidence is never a zero.
  rows = new Map();
 }
 const now = Date.now();
 return projects.map(p => p.erasing_since ? p : {...p, intake:intake(rows.get(p.id), now)});
}
