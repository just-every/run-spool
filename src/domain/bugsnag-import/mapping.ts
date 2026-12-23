import branding from '../../branding.json' with { type: 'json' };
import type { SourceBundle, SourceRecord, ImportMapping } from '../../modules/import-kit/src/types';
import { organizationMapping } from '../sentry-import/mapping';
import { bugsnagEvent, eventId, eventRelease, releaseIdentity } from './event';
import type { Held } from '../sentry-import/release-order';
import { mappingVersion } from './source';
import { nativeFrames, nativeStackReason } from './native';
import { bugsnagKeys, groupingHashKeys, snoozeDetails } from './known';
// Bugsnag's workflow states between open and fixed are still open work here.
const states:Record<string,string>={open:'unresolved','in progress':'unresolved',for_review:'unresolved',fixed:'resolved',ignored:'ignored',snoozed:'ignored'};
/** Vendor fields in the shape the shared inert native graph reads. */
export function translateRecords(bundle:SourceBundle):Map<string,SourceRecord> {
 const translated=new Map<string,SourceRecord>();
 for(const record of bundle.records){
  const p=record.payload as any,d=p.data;let kind=record.kind,data=d;
  if(kind==='projects')data={id:d.id,slug:d.id,name:d.name,dateCreated:d.created_at};
  if(kind==='releases')data={version:releaseIdentity(d.app_version,d.release_stage,d.app_version_code??d.app_bundle_version),dateCreated:d.release_time,projects:[{slug:p.project}]};
  if(kind==='errors'){kind='issues';data={id:d.id,title:`${d.error_class}: ${d.message}`,status:states[d.status]??d.status,firstSeen:d.first_seen,lastSeen:d.last_seen,...snoozeDetails(d)?{statusDetails:snoozeDetails(d)}:{}};}
  if(kind==='events')data={...d,eventID:eventId(p.organization,p.project,d.id),release:eventRelease(d.app),groupID:d.error_id,__organization:p.organization,__project:p.project};
  translated.set(JSON.stringify([record.kind,record.sourceId]),{...record,kind,payload:kind==='manifest'?record.payload:{...p,data,...kind==='issues'?{issueKeys:groupingHashKeys(d)}:{}}});
 }
 return translated;
}
/** Translate vendor records, retaining original source rows. `held` is what this installation already keeps of them. */
export function bugsnagMapping(bundle:SourceBundle,operationKey:string,translated=translateRecords(bundle),held?:Held):ImportMapping {
 const native=organizationMapping({...bundle,records:[...translated.values()]},operationKey,'bugsnag',data=>bugsnagEvent(data,data.__organization,data.__project),held,undefined,
  (project,data)=>bugsnagKeys(project,data,data.__organization,data.__project));
 // The door compares source hashes: an unchanged error is read again when other records give it an event, a key or a release.
 for(const record of bundle.records){
  const {releaseSeq,eventCount,known}=translated.get(JSON.stringify([record.kind,record.sourceId]))!.payload as any;
  if(record.kind==='errors')Object.assign(record.payload as any,{releaseSeq,eventCount,...known?{known}:{}});
 }
 return {version:mappingVersion,map(record){
  const converted=translated.get(JSON.stringify([record.kind,record.sourceId]))!;
  const result=native.map(converted),d=(record.payload as any).data;
  if(d){
   const represented:Record<string,string[]>={projects:['id','name','created_at'],errors:['id','error_class','message','status','first_seen','last_seen'],events:['id','error_id','exceptions','threads','app','received_at','breadcrumbs','severity'],releases:['id','app_version','app_version_code','app_bundle_version','release_stage','release_time']};
   result.unmapped=Object.keys(d).filter(key=>!(represented[record.kind]??[]).includes(key)).map(field=>({field,reason:`Retained in private Bugsnag source custody only; not activated in ${branding.name}.`}));
   if(d.reopen_rules&&snoozeDetails(d))result.unmapped=result.unmapped.filter(row=>row.field!=='reopen_rules');
   if(record.kind==='events')result.unmapped.push({field:'exceptions',reason:'Exported stack locations and native addresses are retained as evidence; private metadata and source text are excluded. Exported symbolication is not fresh native symbol decoding.'});
   if(record.kind==='events'&&nativeFrames(d).frames>0)result.unmapped.push({field:'native_frames',reason:'Unsupported: '+nativeStackReason});
   for(const effect of result.effects){const value=effect.value as any;if(record.kind==='events')value.source.id=d.id;}
  }
  return result;
 }};
}
