import { listedIssueSql } from '../issue-attention';
import { openMatter } from '../follow-up/types';
import { captureFact } from './capture-history';
import { scrub } from '../privacy';
import { primaryShortIdSql } from '../short-ids/lookup';
import { digestPeriod } from './calendar';
import type { ServiceWork } from './service-batch';
import { statement as s } from './types';

export type Period=ReturnType<typeof digestPeriod>;
/** A digest that is due and not queued yet: what it reads and, once that is known, how it is stored. */
export type DueDigest={projects:string[];period:Period;compose:(contents:DigestContents[])=>ServiceWork};
type Issue={title:string;state:string;short_id:string|null;new_work:number;regressed:number;unowned:number;total:number;new_total:number;regressed_total:number;unowned_total:number};
export type DigestContents={issues:Issue[];totals:{total:number;fresh:number;regressed:number;unowned:number};
 usage:{reason:string;count:number}[];attention:{source:string;state:string;reason:string;count:number}[];held:number};

/** Reads each timezone's calendar once a run, however many projects and people share it. */
export function periodsAt(time:number) {
 const known=new Map<string,Period>();
 return (zone:string,kind:string,hour:number)=>{
  const key=JSON.stringify([zone,kind,hour]);let period=known.get(key);
  if(!period)known.set(key,period=digestPeriod(time,zone,kind,hour));
  return period;
 };
}
export const contentsKey=(project:string,period:Period)=>JSON.stringify([project,period.start,period.end]);

/** What the digests say about each project and period, in one call. */
export async function digestContents(db:D1Database,wanted:{project:string;period:Period}[]) {
 const reads=[...new Map(wanted.map(read=>[contentsKey(read.project,read.period),read]))],found=new Map<string,DigestContents>();
 const results=await db.batch<any>(reads.flatMap(([,{project,period:{start,end}}])=>[
  s(db,`WITH work AS (
   SELECT i.id,i.title,i.state,${primaryShortIdSql('i')} short_id,i.first_seen>=?2 AND i.first_seen<?3 AND NOT ${captureFact('import_known','i.id')} new_work,
    EXISTS(SELECT 1 FROM alerts a WHERE a.project=i.project AND a.issue=i.id AND a.kind='regression' AND a.created>=?2 AND a.created<?3) regressed,
    NOT EXISTS(SELECT 1 FROM issue_assignments x WHERE x.project=i.project AND x.issue=i.id) unowned
   FROM issues i WHERE i.project=?1 AND ${listedIssueSql('i')})
   SELECT *,COUNT(*) OVER() total,SUM(new_work) OVER() new_total,SUM(regressed) OVER() regressed_total,SUM(unowned) OVER() unowned_total
   FROM work WHERE new_work OR regressed OR state='open' ORDER BY id LIMIT 50`,project,start,end),
  s(db,'SELECT reason,SUM(count) count FROM outcomes WHERE project=? AND window>=? AND window<? GROUP BY reason ORDER BY reason',project,start,end),
  s(db,"SELECT source,state,reason,COUNT(*) count FROM follow_up_attention a WHERE project=? AND state NOT IN ('completed','canceled') AND "+openMatter('a')+" GROUP BY source,state,reason ORDER BY source,state,reason",project),
  s(db,'SELECT COUNT(*) n FROM alert_suppressed WHERE project=? AND released_at IS NULL',project),
 ]));
 reads.forEach(([key],k)=>{
  const [issues,usage,attention,held]=results.slice(4*k,4*k+4).map(result=>result.results),first:Issue|undefined=issues[0];
  found.set(key,{issues,usage,attention,held:held[0].n,
   totals:{total:first?.total??0,fresh:first?.new_total??0,regressed:first?.regressed_total??0,unowned:first?.unowned_total??0}});
 });
 return found;
}
export const issueLine=(issue:Issue,length:number)=>`${issue.short_id?issue.short_id+' · ':''}${scrub(issue.title).slice(0,length)} | ${issue.state}`;
