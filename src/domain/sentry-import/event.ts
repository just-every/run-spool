import { convertSentry } from '../sentry/convert.ts';
import type { Envelope } from '../privacy.ts';
/** Sentry's owner API event detail is a different contract from SDK wire JSON.
 * An exception event keeps its last exception and its stack when Sentry has
 * one; an event without an exception (a message, a CSP report and the like) is
 * kept as its message, the way native intake keeps a message event. */
export function apiEvent(value: any): { event: Envelope; received: number; raw: boolean; releaseDropped?: boolean } {
  if(!value || typeof value!=='object' || !Array.isArray(value.entries))throw new Error('Event detail entries required');
  const exceptionEntry=value.entries.find((entry:any)=>entry?.type==='exception');
  const values=exceptionEntry?.data?.values;
  const exception=Array.isArray(values)&&values.length?values.at(-1):undefined;
  if(exception!==undefined&&(!exception||typeof exception!=='object'))throw new Error('Exception event detail required');
  const stack=exception?.rawStacktrace??exception?.stacktrace;
  const frames=Array.isArray(stack?.frames)?stack.frames.map((frame:any)=>({filename:frame.filename,abs_path:frame.absPath,lineno:frame.lineNo,colno:frame.colNo,function:frame.function})):[];
  const breadcrumbs=value.entries.find((entry:any)=>entry?.type==='breadcrumbs')?.data?.values;
  const environmentTags=Array.isArray(value.tags)?value.tags.filter((tag:any)=>tag?.key==='environment').map((tag:any)=>tag.value):[];
  if(new Set(environmentTags).size>1 || value.environment && environmentTags.some((environment:any)=>environment!==value.environment))throw new Error('Conflicting exported environment');
  const common={event_id:value.eventID,release:typeof value.release==='object'?value.release?.version:value.release,dist:value.dist,environment:value.environment??environmentTags[0],breadcrumbs};
  const event=convertSentry(exception
    ? {...common,exception:{values:[{type:exception.type,value:exception.value,...frames.length?{stacktrace:{frames}}:{}}]}}
    : {...common,message:messageOf(value)});
  const received=Date.parse(value.dateCreated??value.dateReceived);
  if(!Number.isSafeInteger(received)||received<0)throw new Error('Event detail timestamp required');
  return {event,received,raw:!!exception?.rawStacktrace&&frames.length>0};
}
/** The text Sentry shows for an event without an exception: its message entry,
 * else its own message, else its title (a CSP report's "Blocked 'script' from …"). */
function messageOf(value: any): string {
  const entry=value.entries.find((row:any)=>row?.type==='message')?.data;
  for(const text of [entry?.formatted,entry?.message,value.message,value.title])if(typeof text==='string'&&text.trim())return text;
  throw new Error('Event detail has no exception or message');
}
