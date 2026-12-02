import type { SourceBundle, SourceRecord, ImportMapping } from '../../modules/import-kit/src/types';
import { organizationMapping } from '../sentry-import/mapping';
import { bugsnagEvent, eventId, releaseIdentity } from './event';
import type { Held } from '../sentry-import/release-order';
import { mappingVersion } from './source';
import { nativeFrames, nativeStackReason } from './native';
const states:Record<string,string>={open:'unresolved','in progress':'unresolved',for_review:'unresolved',fixed:'resolved',ignored:'ignored',snoozed:'ignored'};
const keyOf=(record:SourceRecord)=>JSON.stringify([record.kind,record.sourceId]);
const custody='Retained in private Bugsnag source custody only; not activated in Spool.';
const fieldReasons:Record<string,string>={
 assigned_collaborator_id:'Historical assignment stays in source custody; workbench assignments are not created by this import.',
 assigned_team_id:'Historical team assignment stays in source custody; Bugsnag teams are not installed.',
 linked_issues:'External tracker links remain private; no tracker integration is configured and no URL is fetched.',
 created_issue:'The legacy external tracker link remains private; no URL is fetched.',
 total_sessions_count:'Source aggregate appears in the receipt; the historical session stream is unavailable.',
 unhandled_sessions_count:'Source aggregate appears in the receipt; the historical session stream is unavailable.',
};
/** Translate vendor fields into the shared inert native graph, retaining original source rows. */
export function bugsnagMapping(bundle:SourceBundle,operationKey:string,held:Held):ImportMapping {
 const translated=new Map<string,SourceRecord>();
 const refused=new Map<string,string>();
 const releases=new Map<string,string>();
 for(const record of bundle.records){
  const p=record.payload as any,d=p.data;let kind=record.kind,data=d;
  if(kind==='projects')data={id:d.id,slug:d.id,name:d.name,dateCreated:d.created_at};
  if(kind==='releases') {
   try {
    const build=d.app_version_code??d.app_bundle_version;
    const version=releaseIdentity(d.app_version,d.release_stage,build);
    const key=JSON.stringify([p.project,version]), previous=releases.get(key);
    if(previous && previous!==record.sourceId) throw new Error('Another source release maps to the same project, version, stage and build.');
    releases.set(key,record.sourceId);
    data={version,importBuild:String(build??'unspecified'),dateCreated:d.release_time,projects:[{slug:p.project}]};
   } catch(error) {refused.set(keyOf(record),(error as Error).message);continue;}
  }
  if(kind==='errors'){
   kind='issues';
   data={id:d.id,title:[d.error_class,d.message].filter(value=>typeof value==='string'&&value).join(': '),
    status:d.discarded===true?'ignored':Object.hasOwn(states,d.status)?states[d.status]:d.status,firstSeen:d.first_seen,lastSeen:d.last_seen};
  }
  if(kind==='events')data={...d,eventID:eventId(p.organization,p.project,d.id),groupID:d.error_id,__organization:p.organization,__project:p.project};
  translated.set(keyOf(record),{...record,kind,payload:kind==='manifest'?record.payload:{...p,data}});
 }
 const native=organizationMapping({...bundle,records:[...translated.values()]},operationKey,'bugsnag',data=>bugsnagEvent(data,data.__organization,data.__project),held);
 // The door fingerprints the original Bugsnag records. Include dependencies
 // computed by the shared mapper so catch-up reconsiders unchanged API rows.
 for (const record of bundle.records) {
  const converted=translated.get(keyOf(record))?.payload as any;
  const payload=record.payload as any;
  if (converted?.releaseSeq!==undefined) payload.releaseSeq=converted.releaseSeq;
  if (converted?.eventCount!==undefined) payload.eventCount=converted.eventCount;
 }
 return {version:mappingVersion,map(record){
  const failure=refused.get(keyOf(record));
  if(failure)return {effects:[],rejection:failure};
  const converted=translated.get(keyOf(record))!;
  const result=native.map(converted),{data:d,project}=(record.payload as any);
  if(record.kind==='manifest'){
   const organization=(record.payload as any).organization;
   result.unmapped=[...result.unmapped??[],...Object.keys(organization).filter(key=>!['id','name','created_at'].includes(key))
    .map(field=>({field:'organization.'+field,reason:custody}))];
  }
  if(d){
   const represented:Record<string,string[]>={
    projects:['id','name','created_at'],errors:['id','error_class','message','status','first_seen','last_seen','discarded'],
    events:['id','error_id','exceptions','threads','app','received_at','breadcrumbs','severity','is_full_report'],
    releases:['id','app_version','app_version_code','app_bundle_version','release_stage','release_time'],
    collaborators:['id','email','name','created_at','pending_invitation','paid_for','is_admin','project_roles','project_ids'],
   };
   const nativeLosses=result.unmapped??[];
   result.unmapped=Object.keys(d).filter(key=>!(represented[record.kind]??[]).includes(key)).map(field=>({field,reason:Object.hasOwn(fieldReasons,field)?fieldReasons[field]:custody}));
   if(record.kind==='collaborators')result.unmapped.push({reason:project===null
    ?'History admission carries no access. An owner can review and approve the organization roster separately.'
    :'Project collaborator inventory stays private; activation requires the organization collaborator response.'});
   if(record.kind==='errors'){
    result.unmapped.push(...nativeLosses.filter(loss=>loss.field==='title'));
    if(d.discarded===true)result.unmapped.push({field:'discarded',reason:'Historical issue is suppressed; the Bugsnag rule that discards future occurrences is not recreated.'});
    if(['in progress','for_review','snoozed'].includes(d.status))result.unmapped.push({field:'status',reason:d.status==='snoozed'
     ?'Snoozed history is suppressed; source snooze expiry and reopening conditions are not recreated.'
     :'Historical issue is open; the source triage substate has no native equivalent.'});
   }
   if(record.kind==='events'){
    result.unmapped.push(...nativeLosses.filter(loss=>loss.field==='release'||loss.field==='stacktrace'));
    result.unmapped.push({field:'exceptions',reason:'Supported exception text and frame locations are scrubbed into history; source text and provider-specific details remain private.'});
    if(Array.isArray(d.exceptions)&&d.exceptions.some((exception:any)=>Array.isArray(exception?.stacktrace)&&exception.stacktrace.some((frame:any)=>frame?.source_control_link)))
     result.unmapped.push({field:'exceptions.stacktrace.source_control_link',reason:'Exported source-control links are private; source files are not fetched.'});
    if(Array.isArray(d.breadcrumbs)&&d.breadcrumbs.length)
     result.unmapped.push({field:'breadcrumbs',reason:'Breadcrumb names and types are scrubbed into evidence; source timestamps and metadata are private.'});
    if(!d.app?.version||!d.app?.releaseStage)result.unmapped.push({field:'app',reason:'Missing version or stage stays unlinked to a release; an absent stage is shown as unknown.'});
    if(d.app&&Object.keys(d.app).some(key=>!['version','releaseStage','versionCode','bundleVersion','type'].includes(key)))
     result.unmapped.push({field:'app',reason:'App fields beyond version, stage, build and platform stay in private source custody.'});
   }
   if(record.kind==='events'&&nativeFrames(d).frames>0)result.unmapped.push({field:'native_frames',reason:'Unsupported: '+nativeStackReason});
   for(const effect of result.effects){const value=effect.value as any;if(record.kind==='events')value.source.id=d.id;}
  }
  return result;
 }};
}
