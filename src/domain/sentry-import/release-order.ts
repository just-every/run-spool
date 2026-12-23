import type { ParsedRecord } from '../../modules/import-kit/src/types';
import { nativeIssue as issueId, nativeProject as projectId } from './native-identity';

export interface HeldRelease {
  project: string;
  name: string;
  seq: number;
  build: string;
  imported: number;
}
interface HeldEvent { project: string; issue: string; id: string; seq: number }
interface HeldEventStats { issue: string; count: number; seq: number }

export interface Held {
  releases: HeldRelease[];
  highest: {project:string; seq:number}[];
  events: HeldEvent[];
  eventStats: HeldEventStats[];
  /** What earlier parts stored on an issue that a later capture may not carry again. */
  stored: {id:string; preferences:string|null; known:string|null}[];
  /** Captured events this installation already received live. */
  live: {project:string; id:string; issue:string}[];
  /** Captured events an earlier part imported that retention or an erasure has since removed; an import never brings them back. */
  gone: {project:string; id:string}[];
  occupiedProjects: ReadonlySet<string>;
}

export const nothingHeld: Held = { releases: [], highest: [], events: [], eventStats: [], stored: [], live: [], gone: [], occupiedProjects:new Set() };

// These lookups start with an exact active target. Its owning plan must belong
// to this installation and namespace, even when another source imports here.
const owned = (kind:string,id:string) => `EXISTS(
  SELECT 1 FROM ik_provenance p JOIN ik_door_plans plan ON plan.id=(SELECT substr(operation_key,6) FROM ik_jobs WHERE id=p.job_id)
  WHERE p.destination='spool-owner' AND p.reversed=0 AND p.target_kind='${kind}' AND p.target_id=${id}
   AND plan.job_id=p.job_id AND plan.installation_id=? AND plan.namespace=?)`;

function captureKeys(records:readonly ParsedRecord[],organization:string,vendor?:'bugsnag') {
  const nativeProject=(organization:string,slug:string)=>projectId(organization,slug,vendor),nativeIssue=(organization:string,slug:string,id:string)=>issueId(organization,slug,id,vendor);
  const projects=new Set<string>(), releases=new Set<string>(), issues=new Set<string>(), events=new Set<string>();
  const release=(project:unknown,name:unknown)=>{
   if(typeof project==='string'&&typeof name==='string')releases.add(JSON.stringify([nativeProject(organization,project),name]));
  };
  for(const record of records){
   const {project,data}=record.payload as any;
   if(record.kind==='projects'&&typeof data.slug==='string')projects.add(nativeProject(organization,data.slug));
   if(record.kind==='releases'&&Array.isArray(data.projects))for(const membership of data.projects)release(membership?.slug,data.version);
   if(record.kind==='issues'){
    issues.add(JSON.stringify([nativeProject(organization,project),nativeIssue(organization,project,data.id)]));
    const name=data.lastRelease??data.release??data.firstRelease;
    release(project,name?.version??name);
   }
   if(record.kind==='events'){
    events.add(JSON.stringify([nativeProject(organization,project),data.eventID.toLowerCase()]));
    release(project,data.release?.version??data.release);
   }
  }
  return {projects:JSON.stringify([...projects]),releases:`[${[...releases].join(',')}]`,issues:`[${[...issues].join(',')}]`,events:`[${[...events].join(',')}]`};
}

const wantedIssues = `wanted AS (
  SELECT json_extract(k.value,'$[0]') AS project,json_extract(k.value,'$[1]') AS id FROM json_each(?) k
  WHERE ${owned('issue',"json_extract(k.value,'$[1]')")}
)`;
const captured = `captured AS (
  SELECT json_extract(k.value,'$[0]') AS project,json_extract(k.value,'$[1]') AS id FROM json_each(?) k
)`;

/** Load release names and event overlaps in the incoming part. Only the native
 * count and release watermark of each touched issue leave D1 for older events. */
export async function heldRecords(db:D1Database,installation:string,namespace:string,records:readonly ParsedRecord[],checkOccupied:boolean,vendor?:'bugsnag'):Promise<Held> {
  const {organization:source}=records[0].payload as any,organization=vendor?source.id:source.slug;
  const keys=captureKeys(records,organization,vendor), scope=[installation,namespace];
  const [releases,highest,events,eventStats,stored,live,gone,occupied] = await db.batch([
    db.prepare(`SELECT r.project,r.name,r.seq,r.build,${owned('release','json_array(r.project,r.name)')} AS imported
      FROM json_each(?) k CROSS JOIN releases r WHERE r.project=json_extract(k.value,'$[0]') AND r.name=json_extract(k.value,'$[1]')
      AND ${owned('project','r.project')}`).bind(...scope,keys.releases,...scope),
    db.prepare(`SELECT k.value AS project,coalesce((SELECT max(r.seq) FROM releases r WHERE r.project=k.value),0) AS seq
      FROM json_each(?) k WHERE ${owned('project','k.value')}`).bind(keys.projects,...scope),
    db.prepare(`WITH ${wantedIssues},${captured}
      SELECT e.project,e.issue,e.id,e.release_seq AS seq FROM captured k CROSS JOIN events e
      WHERE e.project=k.project AND e.id=k.id AND (e.project,e.issue) IN (SELECT project,id FROM wanted)`).bind(keys.issues,...scope,keys.events),
    db.prepare(`WITH ${wantedIssues},${captured}
      SELECT e.issue,count(*) AS count,max(e.release_seq) AS seq FROM wanted w CROSS JOIN events e
      WHERE e.project=w.project AND e.issue=w.id AND (e.project,e.id) NOT IN (SELECT project,id FROM captured)
      GROUP BY e.issue`).bind(keys.issues,...scope,keys.events),
    db.prepare(`WITH ${wantedIssues}
      SELECT m.id,json_extract(m.source,'$.preferences') AS preferences,json_extract(m.source,'$.known') AS known
      FROM wanted w CROSS JOIN sentry_import_targets m
      WHERE m.kind='issue' AND m.id=w.id AND (json_type(m.source,'$.preferences')='object' OR json_type(m.source,'$.known')='array')`).bind(keys.issues,...scope),
    db.prepare(`WITH ${captured} SELECT e.project,e.id,e.issue FROM captured k CROSS JOIN events e
      WHERE e.project=k.project AND e.id=k.id AND e.historical=0`).bind(keys.events),
    db.prepare(`WITH ${captured} SELECT k.project,k.id FROM captured k
      WHERE NOT EXISTS(SELECT 1 FROM events e WHERE e.project=k.project AND e.id=k.id) AND ${owned('event','json_array(k.project,k.id)')}`).bind(keys.events,...scope),
    db.prepare(`SELECT n.id FROM json_each(?) k CROSS JOIN projects n WHERE n.id=k.value AND ?
      AND NOT ${owned('project','n.id')}`).bind(keys.projects,Number(checkOccupied),...scope),
  ]);
  return {releases:releases.results as unknown as HeldRelease[],highest:highest.results as Held['highest'],events:events.results as HeldEvent[],
    eventStats:eventStats.results as HeldEventStats[],stored:stored.results as Held['stored'],live:live.results as Held['live'],gone:gone.results as Held['gone'],
    occupiedProjects:new Set((occupied.results as {id:string}[]).map(row=>row.id))};
}

export class ProjectReleaseOrder {
  readonly byName = new Map<string, HeldRelease>();
  readonly sequences = new Map<string, number>();
  private highest: number;

  constructor(held: Held, projectId: string) {
    this.highest=held.highest.find(row=>row.project===projectId)?.seq ?? 0;
    for (const row of held.releases) {
      if (row.project !== projectId) continue;
      this.byName.set(row.name, row);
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
