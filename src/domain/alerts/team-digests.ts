import branding from '../../branding.json';
import { issueLine, type DigestContents, type DueDigest, type Period } from './digest-contents';
import { statement as s } from './types';

type Setting={organization:string;team:string;member:string;timezone:string;daily:number;weekly:number;hour:number;created:number};
export const teamDigestSettings=(db:D1Database)=>s(db,'SELECT * FROM spool_team_digest_settings WHERE daily=1 OR weekly=1 ORDER BY organization,team,member');
/** The digests whose period is over, whether or not they were queued. */
export const teamDigests=(settings:Setting[],period:(zone:string,kind:string,hour:number)=>Period)=>settings.flatMap(row=>(['daily','weekly'] as const).flatMap(kind=>{
 if(!row[kind])return [];
 const over=period(row.timezone,kind,row.hour);
 return over.due<row.created?[]:[{row,kind,period:over}];
}));
type Candidate=ReturnType<typeof teamDigests>[number];
/** Names the candidates not queued yet whose member may receive them now, with exactly the projects that member may read. */
export const missingTeamDigests=(db:D1Database,candidates:Candidate[],limit:number)=>s(db,`SELECT * FROM (
 SELECT c.key place,m.version,(SELECT json_group_array(project) FROM (SELECT t.project FROM spool_project_teams t WHERE t.organization=m.organization AND t.team=json_extract(c.value,'$[1]')
   AND (o.role='owner' OR m.role='admin' OR EXISTS(SELECT 1 FROM spool_project_grants g WHERE g.project=t.project AND g.member=m.id)) ORDER BY t.project)) projects
 FROM json_each(?) c JOIN spool_members m ON m.id=json_extract(c.value,'$[2]') AND m.organization=json_extract(c.value,'$[0]') AND m.state='active'
 JOIN oa_operators o ON o.id=m.operator_id AND o.status='active'
 WHERE (o.role='owner' OR m.role IN ('admin','member','read-only'))
  AND NOT EXISTS(SELECT 1 FROM spool_team_mail x WHERE x.organization=m.organization AND x.team=json_extract(c.value,'$[1]') AND x.member=m.id AND x.kind=json_extract(c.value,'$[3]') AND x.period=json_extract(c.value,'$[4]'))
 ) WHERE projects<>'[]' ORDER BY place LIMIT ?`,JSON.stringify(candidates.map(({row,kind,period})=>[row.organization,row.team,row.member,kind,period.key])),limit);

const projectLines=(project:string,{issues,totals,usage,attention,held}:DigestContents)=>{
 const states=new Map<string,number>();for(const item of attention)states.set(item.state,(states.get(item.state)??0)+item.count);
 return [
  `Project ${project}: new ${totals.fresh}; regressed ${totals.regressed}; unowned ${totals.unowned}; work ${totals.total}; held alerts ${held}.`,
  ...issues.map(issue=>issueLine(issue,200)),
  `Capture receipts / usage (including loss): ${usage.map(item=>`${item.reason} ${item.count}`).join(', ')||'none'}.`,
  `Needs attention: ${[...states].sort(([a],[b])=>a<b?-1:1).map(([state,count])=>`${state} ${count}`).join(', ')||'none'}.`,
 ];
};
export function dueTeamDigest(db:D1Database,time:number,{row,kind,period}:Candidate,missing:{version:number;projects:string}):DueDigest {
 const projects=JSON.parse(missing.projects) as string[];
 return {projects,period,compose:contents=>{
  const body=`${branding.name} ${kind} team digest for ${row.team}\nTimezone: ${row.timezone}. Completed calendar period: ${period.key}.\nUTC coverage: ${new Date(period.start).toISOString()} to ${new Date(period.end).toISOString()}.\n${contents.flatMap((content,k)=>projectLines(projects[k],content)).join('\n')}\nFull backlog remains in ${branding.name}. Quiet hours and maintenance do not remove capture receipts or held alerts. No event payload is included.`;
  // The per-member key permits different project grants within the same team. A member who changed since is read again.
  return {project:projects[0],statements:[s(db,`INSERT INTO spool_team_mail(id,organization,team,member,kind,period,body,created,updated,projects,member_version)
   SELECT ?,?,?,?,?,?,?,?,?,?,m.version FROM spool_members m WHERE m.id=? AND m.version=? AND m.state='active' ON CONFLICT(organization,team,member,kind,period) DO NOTHING`,crypto.randomUUID(),row.organization,row.team,row.member,kind,period.key,body,time,time,missing.projects,row.member,missing.version)]};
 }};
}
