/** Native releases consume a sequence in their own project even when a Sentry
 * capture no longer lists them, or a Spool operator registered them locally. */
export interface HeldRelease {
  project: string;
  name: string;
  seq: number;
  build: string;
  imported: number;
}

/** An event already held by an issue this import owns. A catch-up keeps the
 * events its capture no longer lists, so the issue's count and release
 * watermark cover them too (a native archive restores nothing less). */
export interface HeldEvent {
  project: string;
  issue: string;
  id: string;
  seq: number;
}

export interface Held {
  releases: HeldRelease[];
  events: HeldEvent[];
  preferences: {id:string; preferences:string}[];
}

export const nothingHeld: Held = { releases: [], events: [], preferences: [] };

const owned = `WITH owned AS (
    SELECT p.target_kind, p.target_id FROM ik_provenance p
    JOIN ik_door_plans plan ON plan.job_id=p.job_id
    WHERE plan.installation_id=? AND plan.namespace=? AND p.destination='spool-owner'
      AND p.reversed=0 AND p.target_kind IN ('project','release','issue')
  )`;

export async function heldRecords(db: D1Database, installation: string, namespace: string): Promise<Held> {
  const [releases, events, preferences] = await db.batch([
    db.prepare(`${owned}
  SELECT r.project, r.name, r.seq, r.build, EXISTS(
    SELECT 1 FROM owned WHERE target_kind='release' AND target_id=json_array(r.project,r.name)
  ) AS imported FROM releases r
  WHERE r.project IN (SELECT target_id FROM owned WHERE target_kind='project')`).bind(installation, namespace),
    db.prepare(`${owned}
  SELECT e.project, e.issue, e.id, e.release_seq AS seq FROM events e
  WHERE e.issue IN (SELECT target_id FROM owned WHERE target_kind='issue')`).bind(installation, namespace),
    db.prepare(`${owned}
  SELECT id,json_extract(source,'$.preferences') preferences FROM sentry_import_targets
  WHERE kind='issue' AND id IN (SELECT target_id FROM owned WHERE target_kind='issue')
   AND json_type(source,'$.preferences')='object'`).bind(installation,namespace),
  ]);
  return { preferences:preferences.results as unknown as Held['preferences'], releases: releases.results as unknown as HeldRelease[], events: events.results as unknown as HeldEvent[] };
}

export class ProjectReleaseOrder {
  readonly byName = new Map<string, HeldRelease>();
  readonly sequences = new Map<string, number>();
  private highest = 0;

  constructor(held: HeldRelease[], projectId: string) {
    for (const row of held) {
      if (row.project !== projectId) continue;
      this.byName.set(row.name, row);
      this.highest = Math.max(this.highest, row.seq);
      if (row.imported) this.sequences.set(row.name, row.seq);
    }
  }

  allocate(names: [string, number][]) {
    names.sort(([a, left], [b, right]) => left - right || a.localeCompare(b));
    for (const [name] of names) {
      if (!this.byName.has(name)) this.sequences.set(name, ++this.highest);
    }
  }
}
