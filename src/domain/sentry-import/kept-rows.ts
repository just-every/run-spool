import { canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
import type { D1Database } from '../../modules/import-kit/src/d1/types.ts';
import { importReadReasons, rejectionReasonCode } from './read-reasons';
import { sentryTargets } from './targets';

/** The kit answers a record that was changed here with a rejection. Nothing of it was refused: the row stays as
 * people left it, so every response names it apart from what cannot be imported. */
export const changedHere=(reason:unknown)=>typeof reason==='string'&&rejectionReasonCode(reason)==='native_edit_conflict';
export const keptReason=(kind:string)=>kind==='events'?'event_no_longer_kept':'kept_as_edited_here';
export function splitKept<R extends {kind:string;reason:string},C extends {rejected:number}>(rejected:R[],counts:C) {
 const kept=rejected.filter(row=>changedHere(row.reason)).map(row=>({...row,reason:importReadReasons[keptReason(row.kind)],reasonCode:keptReason(row.kind)}));
 return {rejected:rejected.filter(row=>!changedHere(row.reason)),kept,counts:{...counts,rejected:counts.rejected-kept.length,kept:kept.length}};
}
/** A record whose own rows are all here, but changed, reads as kept. One whose row is missing stays mismatched. */
async function reconciled(db:D1Database,body:any) {
 const targets=(row:any)=>row.conflicts.map((key:string)=>key.startsWith('[')?JSON.parse(key):[]) as string[][];
 const changed=body.sourceIds.filter((row:any)=>row.status==='mismatched').flatMap(targets).filter((target:string[])=>target.length);
 const {rows}=changed.length?await sentryTargets.listSelected!(db,'spool-owner',changed.map(([kind,id]:string[])=>({kind,id}))):{rows:[]};
 const present=new Set(rows.map(row=>canonicalJson([row.targetKind,row.targetId])));
 let kept=0,explained=0;
 const sourceIds=body.sourceIds.map((row:any)=>{
  if(row.status==='explained'&&changedHere(row.reason))explained++;
  else if(row.status!=='mismatched'||!targets(row).every(target=>present.has(canonicalJson(target))))return row;
  kept++;
  return {kind:row.kind,sourceId:row.sourceId,status:'kept_as_edited_here',reason:importReadReasons[keptReason(row.kind)]};
 });
 return {...body,ok:sourceIds.every((row:any)=>row.status!=='mismatched'),sourceIds,counts:{...body.counts,explained:body.counts.explained-explained,kept}};
}
export async function keptResponse(db:D1Database,response:Response,action:string|undefined) {
 if(!response.ok||action!=='plan'&&action!=='reconcile')return response;
 const body=await response.json<any>();
 const named=action==='plan'?Array.isArray(body.rejected)&&!body.kept?{...body,...splitKept(body.rejected,body.counts)}:body
  :Array.isArray(body.sourceIds)?await reconciled(db,body):body;
 return Response.json(named,{status:response.status,headers:response.headers});
}
