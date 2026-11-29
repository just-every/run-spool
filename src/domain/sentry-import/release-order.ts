/** Native releases consume a sequence in their own project even when a Sentry
 * capture no longer lists them, or a Spool operator registered them locally. */
export interface HeldRelease {
  project: string;
  name: string;
  seq: number;
  build: string;
  imported: number;
}

export async function heldReleases(db: D1Database, installation: string, namespace: string): Promise<HeldRelease[]> {
  const { results } = await db.prepare(`WITH owned AS (
    SELECT p.target_kind, p.target_id FROM ik_provenance p
    JOIN ik_door_plans plan ON plan.job_id=p.job_id
    WHERE plan.installation_id=? AND plan.namespace=? AND p.destination='spool-owner'
      AND p.reversed=0 AND p.target_kind IN ('project','release')
  )
  SELECT r.project, r.name, r.seq, r.build, EXISTS(
    SELECT 1 FROM owned WHERE target_kind='release' AND target_id=json_array(r.project,r.name)
  ) AS imported FROM releases r
  WHERE r.project IN (SELECT target_id FROM owned WHERE target_kind='project')`)
    .bind(installation, namespace).all<HeldRelease>();
  return results;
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
