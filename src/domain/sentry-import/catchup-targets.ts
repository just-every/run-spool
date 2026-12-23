import { loadReferencedPlans, ownerHeads } from '../../modules/import-kit/src/d1/referenced-plans.ts';
import { jsonChunks } from '../../modules/import-kit/src/d1/sets.ts';
import type { D1Database, D1TargetAdapter } from '../../modules/import-kit/src/d1/types.ts';
import type { TargetRow } from '../../modules/import-kit/src/types.ts';
import { loadSnapshot, planRow } from '../../modules/import-kit/src/door/store.ts';
import type { DoorRequest, DoorSnapshot } from '../../modules/import-kit/src/door/types.ts';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity.ts';
import { importedSuppression } from './issue-decision';
import { ownColumns, type HeldRow } from './targets';

/** The value each changed issue's current import wrote, from the plan that wrote it. A withdrawn plan answers nothing.
 * The values are compared, not the revisions: the nightly clean-up lowers a count and leaves the revision alone. */
async function importedIssues(db:D1Database,issues:TargetRow[]) {
  const found:any[]=[],values=new Map<string,any>(),here=new Map(issues.map(row=>[row.targetId,sha256(canonicalJson(row.value))]));
  for(const chunk of jsonChunks([...here.keys()]))found.push(...(await db.prepare(`SELECT p.* FROM json_each(?) k CROSS JOIN ik_provenance p
    WHERE p.destination='spool-owner' AND p.target_kind='issue' AND p.target_id=k.value AND p.reversed=0`).bind(chunk).all<any>()).results);
  const raws=found.filter(raw=>JSON.parse(raw.record_json).valueHash!==here.get(raw.target_id));
  if(!raws.length)return values;
  const plans=await loadReferencedPlans(await ownerHeads(db,raws.map(raw=>raw.job_id)),raws,db);
  for(const raw of raws) {
    const value=plans.get(raw.job_id)?.entries[raw.ordinal]?.effects?.[raw.effect_ordinal]?.value;
    if(value&&sha256(canonicalJson(value))===JSON.parse(raw.record_json).valueHash)values.set(raw.target_id,value);
  }
  return values;
}
interface Decided { manual:string|null; resolution:string|null; active:string|null; imported:string|null }
async function decided(db:D1Database,ids:string[]) {
  const rows=new Map<string,Decided>();
  for(const chunk of jsonChunks(ids))for(const {id,...row} of (await db.prepare(`SELECT i.id,p.manual,
    (SELECT json_object('mode',r.mode,'seen_without_release',r.seen_without_release,'updated',r.updated,'boundary_seq',r.boundary_seq,'observed_seq',r.observed_seq)
      FROM issue_resolutions r WHERE r.project=i.project AND r.issue=i.id) AS resolution,
    (SELECT s.id FROM issue_suppressions s WHERE s.project=i.project AND s.issue=i.id AND s.state='active' AND s.historical=0) AS active,
    (SELECT s.state FROM issue_suppressions s WHERE s.id='${importedSuppression('')}'||i.id) AS imported
    FROM json_each(?) k CROSS JOIN issues i ON i.id=k.value LEFT JOIN issue_priorities p ON p.issue=i.id`).bind(chunk).all<Decided&{id:string}>()).results)rows.set(id,row);
  return rows;
}
/** What people decide about an issue: its state, how it was resolved, what ends its archive and its priority.
 * A resolution made here leaves a row no import writes, and so does an archive made here. An imported archive
 * that ran out by itself is nobody's decision. A title only changes here when its text was removed. */
function decisionsStand(was:any,source:any,now:any,here:Decided) {
  const ranOut=was.state==='suppressed'&&now.state==='open'&&here.imported==='expired';
  return now.title===was.title&&(now.state===was.state||ranOut)&&here.manual===(source.priority??null)
    &&(now.state!=='resolved'||!here.resolution&&now.resolved_seq===was.resolved_seq)
    &&here.active===(now.state==='suppressed'&&source.archived?importedSuppression(was.id):null);
}

/** Targets for planning, applying and reconciling an import. An issue that only got a comment, an assignee or the
 * nightly clean-up still reads as its import left it, so a newer source state reaches it; one that people decided
 * about reads as changed. Undo keeps the exact targets: there any change made here counts. */
function catchupTargets(targets:D1TargetAdapter,reviewed?:()=>Promise<DoorSnapshot>):D1TargetAdapter {
  const revisions=new Map<string,number>();
  let planned:Promise<Map<string,number>>|undefined;
  // The reviewed count must still be the events here and those the plan adds: the clean-up can run between them.
  const counts=()=>planned??=reviewed!().then(({plan})=>{
    const left=new Map<string,number>(),effects=plan.entries.flatMap(entry=>entry.effects);
    for(const effect of effects)if(effect.targetKind==='issue')left.set(effect.targetId,(effect.value as any).native.count);
    for(const effect of effects)if(effect.targetKind==='event'&&effect.expectedRevision===undefined) {
      const {issue}=(effect.value as any).native;
      left.set(issue,(left.get(issue)??0)-1);
    }
    return left;
  });
  async function asImported(db:D1Database,rows:TargetRow[]):Promise<TargetRow[]> {
    const issues=rows.filter(row=>row.targetKind==='issue');
    for(const row of issues)revisions.set(row.targetId,ownColumns(row).native.revision);
    const owned=issues.filter(row=>(row.value as any).source!==null);
    if(!owned.length)return rows;
    const imported=await importedIssues(db,owned);
    if(!imported.size)return rows;
    const decisions=await decided(db,[...imported.keys()]),expected=reviewed&&await counts();
    return rows.map(row=>{
      if(row.targetKind!=='issue')return row;
      const {here}=row as HeldRow,was=imported.get(row.targetId),decision=decisions.get(row.targetId);
      if(!was||!decision)return row;
      const {native,source}=row.value as any;
      if(canonicalJson(source)!==canonicalJson(was.source)||!decisionsStand(was.native,source,native,decision))return row;
      if(expected?.has(row.targetId)&&expected.get(row.targetId)!==native.count)return row;
      // Only the shared Sentry and Bugsnag mapping leaves out events removed here.
      if(native.algorithm!=='sentry-import-v1'&&native.count!==was.native.count)return row;
      return {...row,value:was,here:{...here,native:{...here?.native,...Object.fromEntries(Object.entries(native).filter(([key,value])=>value!==was.native[key]))},
        ...decision.resolution?{resolution:JSON.parse(decision.resolution)}:{}}} as TargetRow;
    });
  }
  // A row the import writes over an issue worked on here takes the next revision, never an earlier one.
  function landing(row:TargetRow):HeldRow {
    const revision=row.targetKind==='issue'&&!(row as HeldRow).here&&revisions.get(row.targetId)||1;
    return revision===1?row:{...row,here:{native:{revision:revision+1},nativeRevision:revision+1}};
  }
  return {
    ...targets,
    async read(db,destination,kind,id) {
      const row=await targets.read(db,destination,kind,id);
      return row&&(await asImported(db,[row]))[0];
    },
    async list(db,destination){return asImported(db,await targets.list(db,destination));},
    async listSelected(db,destination,keys) {
      const {rows,guards}=await targets.listSelected!(db,destination,keys);
      return {rows:await asImported(db,rows),guards};
    },
    matches:(row,destination,kind,id)=>targets.matches(row&&landing(row),destination,kind,id),
    write(row) {
      const landed=landing(row),{native}=ownColumns(landed);
      // A resolution since taken back must not explain the one the source brings.
      return [...targets.write(landed),...landed.here&&native.state==='resolved'
        ?[{sql:'DELETE FROM issue_resolutions WHERE project=? AND issue=?',params:[native.project,native.id]}]:[]];
    },
  };
}
export function withImportTargets(request:DoorRequest,action:string,planId:unknown):DoorRequest {
  if(!['plan','apply','reconcile'].includes(action))return request;
  const reviewed=action==='apply'&&typeof planId==='string'?async()=>loadSnapshot(request,await planRow(request,planId)):undefined;
  return {...request,options:{...request.options,targets:catchupTargets(request.options.targets,reviewed)}};
}
