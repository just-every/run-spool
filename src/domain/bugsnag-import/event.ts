import { convertSentry } from '../sentry/convert';
import { sha256 } from '../../modules/import-kit/src/provenance/identity';
import { identity } from '../privacy';
export const eventId=(org:string,project:string,id:string)=>sha256(JSON.stringify(['bugsnag',org,project,id])).slice(0,32);
export function releaseIdentity(version:any,stage:any,build:any) {
 return identity(`${identity(version,'release')}@${identity(stage?.name??stage,'environment')}+${identity(String(build??'unspecified'),'build')}`,'release');
}
// Data Access v2 declares column_number as a decimal string; SDK exports
// also use numbers. Never coerce empty, signed, fractional or nonfinite text.
const coordinate=(value:any)=>{
 const n=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;
 return Number.isSafeInteger(n)&&n>=0&&n<=1e7?n:undefined;
};
const platforms=new Map([['ios','cocoa'],['android','java'],['browser','javascript'],['browserjs','javascript'],['nodejs','node']]);
const frame=(f:any)=>{
 const column=coordinate(f.column_number??f.columnNumber);
 return {filename:f.file,function:f.method,lineno:coordinate(f.line_number??f.lineNumber),colno:Number.isSafeInteger(column)?column+1:undefined,
  in_app:f.in_project??f.inProject,instruction_addr:f.frame_address??f.frameAddress,symbol_addr:f.symbol_address??f.symbolAddress,image_addr:f.load_address??f.loadAddress,package:f.code_file,
  ...f.macho_uuid?{module:f.macho_uuid}:{}};
};
/** Data Access returns the outermost exception and innermost frame first.
 * Spool's conversion expects the Sentry ordering for both arrays. */
export function bugsnagEvent(data:any,org:string,project:string) {
 if(data.is_full_report===false||!Array.isArray(data.exceptions)||!data.exceptions.length)throw new Error('Full Bugsnag event report with exceptions required.');
 const app=data.app??{},received=Date.parse(data.received_at);
 if(!Number.isSafeInteger(received)||received<0)throw new Error('Bugsnag event timestamp required');
 const event=convertSentry({event_id:eventId(org,project,data.id),platform:platforms.get(app.type)??(typeof app.type==='string' && app.type ? app.type : 'unknown'),
 release:app.version&&app.releaseStage?releaseIdentity(app.version,app.releaseStage,app.versionCode??app.bundleVersion):undefined,
 dist:String(app.versionCode??app.bundleVersion??'unspecified'),environment:app.releaseStage??'unknown',
 exception:{values:[...data.exceptions].reverse().map((e:any)=>({type:e.error_class??e.errorClass,value:e.message,stacktrace:{frames:[...(e.stacktrace??[])].reverse().map(frame)}}))},
 threads:(data.threads??[]).map((t:any)=>({id:t.id,name:t.name,crashed:t.error_reporting_thread??t.errorReportingThread,state:t.state,stacktrace:{frames:[...(t.stacktrace??[])].reverse().map(frame)}})),
 breadcrumbs:[...(data.breadcrumbs??[])].reverse().map((b:any)=>({message:b.name,category:b.type})),level:data.severity},undefined,undefined,undefined,true);
 return {event,received,raw:false};
}
