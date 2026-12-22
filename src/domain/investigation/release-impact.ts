import { eventUserKeySql } from '../identities/read';
import { issueAttentionSql } from '../issue-attention';
import { prioritySql } from '../issue-priority/model';
import { hash } from '../privacy';
import { activeRegression, captureLabel } from './reference';

type ImpactRow = {
 id:string|null; state:string; priority:string; attention:string|null;
 events:number; users:number; unattributed:number; historical:number; firstReceived:number; lastReceived:number;
 totalIssues:number; totalEvents:number; totalUsers:number; totalUnattributed:number; totalHistorical:number;
};
type Coverage = { registered:number; noRelease:number; removalCutoff:number|null };

export async function releaseImpact(db:D1Database, project:string, query:Record<string,string>) {
 const {release=null,issue=null,status='all',sort='affectedUsers',cursor}=query;
 const from=Number(query.from),to=Number(query.to),limit=Number(query.limit??25);
 if(release==='' || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from<0 || from>=to ||
    !Number.isInteger(limit) || limit<1 || limit>25) throw new Error('Invalid release impact window or page size');
 const scope={project,release,from,to,issue,status};
 const encode=async (position:unknown[])=>btoa(JSON.stringify({
  position,signature:await hash(JSON.stringify(['impact-v1',scope,sort,limit,position])),
 }));
 let after:unknown[]=[];
 if(cursor){
  try {
   const {position}=JSON.parse(atob(cursor));
   if(!Array.isArray(position) || position.length!==4 || !position.slice(0,3).every(Number.isSafeInteger) ||
      typeof position[3]!=='string' || !/^[a-f0-9]{64}$/.test(position[3]) || await encode(position)!==cursor)
    throw new Error();
   after=position;
  } catch { throw new Error('Invalid release impact cursor for this query'); }
 }

 // Group before paging. The same filtered occurrence set supplies distinct
 // counts across the entire query, including users seen in several issues.
 // Only the aggregates cross the database boundary.
 const first=sort==='occurrences'?'events':'users';
 const second=sort==='occurrences'?'users':'events';
 const order=`${first} DESC,${second} DESC,lastReceived DESC,id DESC`;
 const counts=`COUNT(*) events,COUNT(DISTINCT userKey) users,COUNT(*)-COUNT(userKey) unattributed,
  COALESCE(SUM(historical),0) historical`;
 const page=db.prepare(`WITH matching AS MATERIALIZED (
   SELECT e.issue id,e.received,e.historical,${eventUserKeySql()} userKey
   FROM events e JOIN issues i ON i.project=e.project AND i.id=e.issue
   LEFT JOIN event_identities x ON x.project=e.project AND x.event=e.id AND x.occurrence=e.occurrence
   WHERE e.project=? AND e.received>=? AND e.received<? ${release===null?'':'AND e.release=?'}
    ${issue?'AND e.issue=?':''} ${status==='all'?'':'AND i.state=?'}
  ), grouped AS (
   SELECT id,${counts},MIN(received) firstReceived,MAX(received) lastReceived FROM matching GROUP BY id
  ), page AS MATERIALIZED (
   SELECT * FROM grouped ${cursor?`WHERE (${first},${second},lastReceived,id)<(?,?,?,?)`:''}
   ORDER BY ${order} LIMIT ?
  ), totals AS (SELECT COUNT(DISTINCT id) issues,${counts} FROM matching)
  SELECT t.issues totalIssues,t.events totalEvents,t.users totalUsers,t.unattributed totalUnattributed,
   t.historical totalHistorical,p.*,i.state,${prioritySql()} priority,${issueAttentionSql}
  FROM totals t LEFT JOIN page p ON 1 LEFT JOIN issues i ON i.project=? AND i.id=p.id
  ORDER BY p.${first} DESC,p.${second} DESC,p.lastReceived DESC,p.id DESC`)
  .bind(project,from,to,...release===null?[]:[release],...issue?[issue]:[],...status==='all'?[]:[status],...after,limit+1,project);
 // Retention records are project-wide. A cutoff alone cannot establish
 // whether a removed event matched this particular release or interval.
 const gaps=db.prepare(`SELECT
  EXISTS(SELECT 1 FROM releases WHERE project=? AND name=?) registered,
  (SELECT COUNT(*) FROM events WHERE project=? AND received>=? AND received<? AND release='') noRelease,
  (SELECT MAX(json_extract(detail,'$.cutoff')) FROM audit WHERE project=? AND kind='retention_gap'
    AND json_extract(detail,'$.removed')>0) removalCutoff`).bind(project,release,project,from,to,project);
 const [results,coverage]=await db.batch([page,gaps]);
 const rows=results.results as ImpactRow[],total=rows[0],gap=coverage.results[0] as Coverage;
 const issues=rows.slice(0,limit).filter(row=>row.id!==null).map(row=>({
  id:row.id,state:row.state,priority:row.priority,activeRegression:activeRegression(row.attention),
  events:row.events,affectedUsers:row.users||null,unattributed:row.unattributed,historicalEvents:row.historical,
  firstReceived:row.firstReceived,lastReceived:row.lastReceived,
 }));
 const last=rows[limit-1];
 return {
  version:2,scope:{...scope,release:captureLabel(release)},sort,limit,
  totals:{issues:total.totalIssues,events:total.totalEvents,affectedUsers:total.totalUsers||null,
   unattributed:total.totalUnattributed,historicalEvents:total.totalHistorical},
  issues,next:rows.length>limit?await encode([last[first],last[second],last.lastReceived,last.id]):null,
  coverage:{
   releaseRegistered:release===null?null:!!gap.registered,projectEventsWithoutRelease:gap.noRelease,
   projectRemovalCutoff:gap.removalCutoff,retentionMayOverlap:gap.removalCutoff!==null && gap.removalCutoff>from,
   events:`Retained receipts in [from,to) across ${release===null?'every release and build, including events without a release and historical imports.':'builds, including historical imports. Missing releases are excluded.'} Pre-receipt loss is unknown.`,
   affectedUsers:'Distinct retained project keys (native client or policy-permitted Sentry identity). Null when unavailable. Unattributed events may affect additional users. Totals deduplicate across issues.',
   current:'State, priority and active regression describe the current issue across releases. Pages reflect current retention and grouping.',
  },
 };
}
