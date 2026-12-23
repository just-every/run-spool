import { canonical } from '../privacy';
import { guard, s } from '../operators/common';
const staleRevisionSql="EXISTS(SELECT 1 FROM json_each(?) r LEFT JOIN issues i ON i.project=? AND i.id=json_extract(r.value,'$.id') WHERE (json_extract(r.value,'$.revision')=0 AND i.id IS NOT NULL) OR (json_extract(r.value,'$.revision')>0 AND (i.id IS NULL OR i.revision<>json_extract(r.value,'$.revision'))))";
export const revisionGuards=(db:D1Database,project:string,revisions:any[])=>[guard(db,'NOT '+staleRevisionSql,JSON.stringify(revisions),project)];
export async function proposalStale(db:D1Database,row:any){
 const revisions=JSON.parse(row.revisions),input=JSON.parse(row.input);
 if(await s(db,'SELECT 1 WHERE '+staleRevisionSql,JSON.stringify(revisions),row.project).first())return true;
 if(input.kind==='rule'){const p=await s(db,'SELECT revision FROM grouping_policies WHERE project=?',row.project).first<any>();if((p?.revision??0)!==input.policyRevision)return true;}
 if(row.state==='approved'&&row.kind!=='rule'&&!await s(db,"SELECT 1 FROM grouping_corrections WHERE project=? AND id=? AND state='preview'",row.project,row.correction).first())return true;
 return false;
}
/** `ownPreview`: this save was previewed and decided by itself. An approved suggestion of the same rules
 * whose issue has changed since then is out of date, and neither blocks the save nor counts as applied by it. */
export async function ruleProposalStatements(db:D1Database,project:string,policy:any,revision:number,ownPreview=false){
 const rows=(await s(db,"SELECT * FROM grouping_proposals WHERE project=? AND kind='rule' AND state IN ('approved','applied')",project).all<any>()).results,jobs:D1PreparedStatement[]=[];
 for(const row of rows){
  const input=JSON.parse(row.input);
  if(row.state==='approved'&&canonical(input.policy)===canonical(policy)){
   if(input.policyRevision!==revision||await proposalStale(db,row)){
    if(!ownPreview)throw new Error('Proposal issue revision conflict');
    jobs.push(s(db,"UPDATE grouping_proposals SET state='stale',updated=? WHERE project=? AND id=?",Date.now(),project,row.id));
    continue;
   }
   jobs.push(guard(db,'EXISTS(SELECT 1 FROM grouping_policies WHERE project=? AND revision=?)',project,revision+1),...revisionGuards(db,project,JSON.parse(row.revisions)),s(db,"UPDATE grouping_proposals SET state='applied',rule_revision=?,updated=? WHERE project=? AND id=?",revision+1,Date.now(),project,row.id));
  }else if(row.state==='applied'){
   const previous=JSON.parse(row.explanation).policy.before;
   if(previous&&canonical(previous)===canonical(policy))jobs.push(s(db,"UPDATE grouping_proposals SET state='undone',updated=? WHERE project=? AND id=?",Date.now(),project,row.id));
  }
 }
 if(jobs.length){jobs.unshift(guard(db,'EXISTS(SELECT 1 FROM grouping_policies WHERE project=? AND revision=?)',project,revision+1));jobs.push(s(db,'DELETE FROM operator_guards'));}
 return jobs;
}
