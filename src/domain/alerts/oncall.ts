import branding from '../../branding.json';
import { validateDestination } from '../../modules/integrations/core/destination';
import { retryAfter } from '../../modules/integrations/core/webhook';
import type { Outcome, WireResponse } from '../../modules/integrations/core/types';
import { scrub } from '../privacy';
import { publicOrigin, issueLink } from './payload';

// Oncall's Events API (just-every/run-oncall, docs/incidents.md "Send an alert event").
export const oncallPrefix='ui-oncall-';
export const isOncall=(id:string)=>id.startsWith(oncallPrefix);
/** A saved destination's rows, by primary key range. */
export const oncallRange=(id:string)=>`${id}>='${oncallPrefix}' AND ${id}<'ui-oncall.'`;
export type OncallConnection={endpoint:string;service:string;environment:string;key:string};
export type OncallEvent={source:string;eventId:string;service:string;environment:string;key:string;generation:string;intent:'trigger'|'recover';severity:'critical'|'warning'|'info';title:string;observedAt:string;evidence:string};

const connectionHelp='Supply the Oncall event address (https://your-oncall/api/ingress/SOURCE), its service ID and its environment, each up to 100 characters';
const plain=(value:unknown):value is string=>typeof value==='string'&&!!value.trim()&&value===value.trim()&&value.length<=100&&!/[\x00-\x1f\x7f]/.test(value)&&scrub(value)===value;
/** The address names the source in its last part. Anything but Oncall's exact public address is refused. */
export function oncallConnection(input:{endpoint:unknown;service:unknown;environment:unknown}) {
 if(typeof input.endpoint!=='string'||!plain(input.service)||!plain(input.environment))throw new Error(connectionHelp);
 let url:URL;try{url=validateDestination(input.endpoint)}catch{throw new Error('Oncall must have a public HTTPS address')}
 let source:string|undefined;try{source=/^\/api\/ingress\/([^/]+)$/.exec(url.pathname)?.[1];source&&=decodeURIComponent(source)}catch{source=undefined}
 if(!source||!plain(source)||url.search||`${url.origin}/api/ingress/${encodeURIComponent(source)}`!==url.href)throw new Error(connectionHelp);
 return {endpoint:url.href,source,service:input.service,environment:input.environment};
}
export const oncallKey=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9._~-]{32,200}$/.test(value);

const singleLine=(value:unknown)=>String(value??'').replace(/[\x00-\x1f\x7f\s]+/g,' ').trim();
/** Oncall refuses more than 300 characters. The start says what a person woken at night needs; only the error's text is cut. */
export function oncallTitle(alert:any,project:string,people:number) {
 const where=singleLine(project).slice(0,80)||'project',hits=people?`${people} ${people===1?'person':'people'}`:'people not known';
 const what:Record<string,string>={new_issue:`New error in ${where}`,regression:`Error is back in ${where}`,reactivation:`Ignored error is back in ${where}`,
  spike:`Error spike in ${where}: ${alert.window?.count??'many'} in ${Math.round((alert.window?.durationMs??60000)/60000)} min`};
 const start=`${what[alert.kind]??what.new_issue} · ${hits}: `,end=alert.shortId?` (${alert.shortId})`:'';
 const room=300-start.length-end.length,title=singleLine(alert.title);
 return start+(title.length>room?title.slice(0,room-1).replace(/[\uD800-\uDBFF]$/,'')+'…':title)+end;
}
export type PageFacts={episode:string;people:number;projectName:string};
export function oncallPage(connection:Omit<OncallConnection,'key'>&{source:string},id:string,alert:any,facts:PageFacts):OncallEvent {
 return {source:connection.source,eventId:id,service:connection.service,environment:connection.environment,
  // Every rule and every later alert of one open error shares this identity, so Oncall keeps one page for it.
  key:alert.issueId,generation:facts.episode,intent:'trigger',severity:'critical',title:oncallTitle(alert,facts.projectName,facts.people),observedAt:alert.occurredAt,evidence:alert.issueUrl??''};
}
/** Carries no error text: it may be sent after retention has removed the error's own copy. */
export const oncallSettle=(page:OncallEvent,id:string,project:string,shortId:string|null,at:number):OncallEvent=>({...page,eventId:id,intent:'recover',
 title:`${shortId??'Error'} was closed in ${branding.name} (${singleLine(project).slice(0,80)})`,observedAt:new Date(at).toISOString()});
export function oncallTest(connection:Omit<OncallConnection,'key'>&{source:string},id:string,project:string,time:number):[OncallEvent,OncallEvent] {
 const event:OncallEvent={source:connection.source,eventId:id,service:connection.service,environment:connection.environment,key:'spool-test',generation:id,intent:'trigger',severity:'info',
  title:`TEST from ${branding.name} for ${singleLine(project).slice(0,80)}. Nothing is wrong and nobody needs to act.`,observedAt:new Date(time).toISOString(),evidence:''};
 return [event,{...event,eventId:id+'.closed',intent:'recover'}];
}

/** Oncall's own receipt for this exact event. A proxy page or another service answering 200 is not one. */
export function oncallReceipt(body:string,event:Pick<OncallEvent,'eventId'|'service'|'observedAt'>):string|null {
 try{
  const r=JSON.parse(body);
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.id)&&typeof r.duplicate==='boolean'&&new Date(r.acceptedAt).toISOString()===r.acceptedAt
   &&!r.truncation&&r.eventId===event.eventId&&r.service===event.service&&r.observedAt===event.observedAt?r.id:null;
 }catch{return null}
}
/** An event has one identity in Oncall, so repeating it is safe: only a refusal of its content ends the attempts. */
export function oncallOutcome(response:WireResponse,event:OncallEvent,now:number):Outcome {
 const status=response.status;
 if(status===200||status===201)return oncallReceipt(response.body,event)?{kind:'accepted',code:'oncall_accepted',status}:{kind:'retryable',code:'oncall_no_receipt',status};
 // A newer return of the same error is already open there, which also closed the earlier one.
 if(status===409&&event.intent==='recover')return {kind:'accepted',code:'oncall_already_settled',status};
 if([202,400,409,413,422].includes(status))return {kind:'rejected',code:status===202?'oncall_incomplete':`oncall_http_${status}`,status};
 return {kind:'retryable',code:`oncall_http_${status}`,status,...status===429||status===503?{retryAfterMs:Math.min(retryAfter(response,now)??0,3600000)}:{}};
}
const answers:Record<string,string>={
 oncall_unreachable:'it could not be reached',oncall_timeout:'it did not answer in time',oncall_no_receipt:'the address answered, but not as Oncall',
 oncall_incomplete:'it took the page as incomplete',oncall_http_401:'it refused the key',oncall_http_403:'it refused the key for this service',oncall_http_404:'it does not know this address',
 oncall_http_429:'it is taking no more events for now',oncall_http_400:'it refused the event; check the service and environment',
};
/** Oncall may have taken the event although its answer never came back. */
export const oncallUnanswered=(code:string)=>/^oncall_(unreachable|timeout|http_5\d\d)$/.test(code);
export const oncallAnswer=(code:string|null|undefined)=>!code?'no attempt could be made':answers[code]??(code.startsWith('oncall_http_')?`it answered HTTP ${code.slice(12)}`:'the send could not be completed');
export const oncallIssueUrl=(origin:string|undefined,project:string,issue:string)=>issueLink(publicOrigin(origin),project,issue);
