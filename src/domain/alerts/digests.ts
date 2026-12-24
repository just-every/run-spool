import branding from '../../branding.json';
import { digestGate, firstPiece, type Room } from '../scheduled/calls';
import { scrubDigest } from './digest-text';
export { scrubDigest } from './digest-text';
import { contentsKey, digestContents, issueLine, periodsAt, type DigestContents, type DueDigest, type Period } from './digest-contents';
import { alertServiceBatches } from './service-batch';
import { dueTeamDigest, missingTeamDigests, teamDigests, teamDigestSettings } from './team-digests';
import { statement as s,type AlertEnvironment } from './types';

type Setting={project:string;timezone:string;daily:number;weekly:number;personal_daily:number;personal_weekly:number;hour:number;created:number};
const projectDigests=(settings:Setting[],period:(zone:string,kind:string,hour:number)=>Period)=>settings.flatMap(row=>(['project','personal'] as const).flatMap(scope=>(['daily','weekly'] as const).flatMap(kind=>{
 if(!row[scope==='personal'?`personal_${kind}` as const:kind])return [];
 const over=period(row.timezone,kind,row.hour);
 // Enabling does not backfill old periods; restore exports disable schedules.
 return over.due<row.created?[]:[{row,scope,kind,period:over}];
})));
type Candidate=ReturnType<typeof projectDigests>[number];
const missingProjectDigests=(db:D1Database,candidates:Candidate[],limit:number)=>s(db,`SELECT c.key place FROM json_each(?) c WHERE NOT EXISTS(SELECT 1 FROM alert_scheduled_mail m
  WHERE m.project=json_extract(c.value,'$[0]') AND m.kind=json_extract(c.value,'$[1]') AND m.scope=json_extract(c.value,'$[2]') AND m.period=json_extract(c.value,'$[3]')) ORDER BY c.key LIMIT ?`,
 JSON.stringify(candidates.map(({row,kind,scope,period})=>[row.project,kind,scope,period.key])),limit);
function dueProjectDigest(db:D1Database,time:number,{row,scope,kind,period}:Candidate):DueDigest {
 return {projects:[row.project],period,compose:([{issues,totals,usage,attention,held}]:DigestContents[])=>{
  const work=issues.map(issue=>`${issueLine(issue,240)}${issue.new_work?' | new':''}${issue.regressed?' | regressed':''}${issue.unowned?' | unowned':''}`);
  const body=scrubDigest(`${branding.name} ${kind} ${scope} digest for ${row.project}\nTimezone: ${row.timezone}. Completed calendar period: ${period.key}.\nUTC coverage: ${new Date(period.start).toISOString()} to ${new Date(period.end).toISOString()}.\nPersonal means the installation owner.\nNew: ${totals.fresh}; regressed: ${totals.regressed}; unowned: ${totals.unowned}; work total: ${totals.total}.\nNew / regressed / unowned work (first 50; full backlog stays in ${branding.name}):\n${work.join('\n')}\nCapture receipts / usage (including loss):\n${usage.map(r=>`${r.reason}: ${r.count}`).join('\n')}\nFailed or overdue automation / Needs attention:\n${attention.map(a=>`${a.source}: ${a.state} / ${a.reason}: ${a.count}`).join('\n')}\nHeld alert backlog: ${held}. Quiet hours and maintenance do not remove receipts or backlog.\nNo event payload is included.`);
  return {project:row.project,statements:[s(db,`INSERT INTO alert_scheduled_mail(id,project,kind,scope,period,body,created,updated) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(project,kind,scope,period) DO NOTHING`,crypto.randomUUID(),row.project,kind,scope,period.key,body,time,time)]};
 }};
}

// A run reads this many projects' contents and writes this many digests at most, which keeps its CPU small too.
const contentsPerRun=12,digestsPerRun=24;
/** Queues the digests that are due, a page a run in six calls. The gate is set once none is left, so an unfinished
 * page goes on with the next minute's run and a finished quarter hour is not looked at again. */
export async function queueDigests(env:AlertEnvironment,time:number,room:Room=()=>true){
 if(!room(firstPiece.digests))return;
 const db=env.DB,period=periodsAt(time);
 const [teamRows,projectRows]=await db.batch<any>([teamDigestSettings(db),
  s(db,'SELECT * FROM alert_digest_settings WHERE daily=1 OR weekly=1 OR personal_daily=1 OR personal_weekly=1 ORDER BY project')]);
 const teams=teamDigests(teamRows.results,period),projects=projectDigests(projectRows.results,period);
 const [teamGaps,projectGaps]=teams.length||projects.length?await db.batch<any>([missingTeamDigests(db,teams,digestsPerRun+1),missingProjectDigests(db,projects,digestsPerRun+1)]):[{results:[]},{results:[]}];
 const due:DueDigest[]=[...teamGaps.results.map((gap:any)=>dueTeamDigest(db,time,teams[gap.place],gap)),...projectGaps.results.map((gap:any)=>dueProjectDigest(db,time,projects[gap.place]))];
 const page:DueDigest[]=[],reads=new Map<string,{project:string;period:Period}>();
 for(const digest of due.slice(0,digestsPerRun)){
  const more=digest.projects.map(project=>({project,period:digest.period})).filter(read=>!reads.has(contentsKey(read.project,read.period)));
  // One digest is always taken, however many projects its team has.
  if(page.length&&reads.size+more.length>contentsPerRun)break;
  for(const read of more)reads.set(contentsKey(read.project,read.period),read);
  page.push(digest);
 }
 if(page.length){
  const contents=await digestContents(db,[...reads.values()]);
  await alertServiceBatches(env,page.map(digest=>digest.compose(digest.projects.map(project=>contents.get(contentsKey(project,digest.period))!))));
 }
 if(page.length===due.length)await s(db,'INSERT INTO spool_work_gates(name,pending,done,run_at) VALUES(?,0,0,?) ON CONFLICT(name) DO UPDATE SET run_at=excluded.run_at',digestGate,time).run();
}
