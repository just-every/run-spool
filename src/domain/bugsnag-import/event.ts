import { convertSentry } from '../sentry/convert';
import { sha256 } from '../../modules/import-kit/src/provenance/identity';
import { identity } from '../privacy';
export const eventId=(org:string,project:string,id:string)=>sha256(JSON.stringify(['bugsnag',org,project,id])).slice(0,32);
export function releaseIdentity(version:any,stage:any,build:any) {
 return identity(`${identity(version,'release')}@${identity(stage?.name??stage,'environment')}+${identity(String(build??'unspecified'),'build')}`,'release');
}
export const eventRelease=(app:any={})=>releaseIdentity(app.version,app.releaseStage,app.versionCode??app.bundleVersion);
// Data Access v2 declares column_number as a decimal string; SDK exports
// also use numbers. Never coerce empty, signed, fractional or nonfinite text.
const coordinate=(value:any)=>{
 const n=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;
 return Number.isSafeInteger(n)&&n>=0&&n<=1e7?n:undefined;
};
const frame=(f:any)=>{
 const column=coordinate(f.column_number??f.columnNumber);
 return {filename:f.file,function:f.method,lineno:coordinate(f.line_number??f.lineNumber),colno:Number.isSafeInteger(column)?column+1:undefined,
  in_app:f.in_project??f.inProject,instruction_addr:f.frame_address??f.frameAddress,symbol_addr:f.symbol_address??f.symbolAddress,image_addr:f.load_address??f.loadAddress,package:f.code_file,
  ...f.macho_uuid?{module:f.macho_uuid}:{}};
};
/** Bugsnag's newest-first exceptions and frames are reordered for native evidence. */
export function bugsnagEvent(data:any,org:string,project:string,extra:(frame:any)=>object=()=>({})) {
 const frames=(stack:any)=>[...(stack??[])].reverse().map((f:any)=>({...frame(f),...extra(f)}));
 if(!Array.isArray(data.exceptions)||!data.exceptions.length)throw new Error('Full Bugsnag event exceptions required');
 const app=data.app??{},received=Date.parse(data.received_at);
 if(!Number.isSafeInteger(received)||received<0)throw new Error('Bugsnag event timestamp required');
 const event=convertSentry({event_id:eventId(org,project,data.id),platform:app.type==='ios'?'cocoa':app.type==='android'?'java':'javascript',
 release:eventRelease(app),dist:String(app.versionCode??app.bundleVersion??'unspecified'),environment:app.releaseStage,
 exception:{values:[...data.exceptions].reverse().map((e:any)=>({type:e.error_class??e.errorClass,value:e.message,stacktrace:{frames:frames(e.stacktrace)}}))},
 threads:(data.threads??[]).map((t:any)=>({id:t.id,name:t.name,crashed:t.errorReportingThread,stacktrace:{frames:frames(t.stacktrace)}})),
 breadcrumbs:[...(data.breadcrumbs??[])].reverse().map((b:any)=>({message:b.name,category:b.type})),level:data.severity});
 return {event,received,raw:false};
}
