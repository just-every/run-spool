import { convertSentry } from '../sentry/convert.ts';
import type { Envelope } from '../privacy.ts';
// Sentry's user tags can contain raw personal identifiers even when user is omitted.
export const importableTag=(tag:any)=>typeof tag?.key==='string'&&tag.key.length>0&&typeof tag.value==='string'
  &&!(/^(?:sentry:)?(?:user(?:$|[.:_])|ip_address$|ip$)/i.test(tag.key));
/** Sentry's owner API event detail is a different contract from SDK wire JSON.
 * An exception event keeps its last exception and the stack Sentry shows for
 * it: the processed (source-mapped) `stacktrace`, never the as-received
 * `rawStacktrace` beside it. Sentry's event platform (php, python, node…)
 * travels with the event. An event without an exception (a message, a CSP
 * report and the like) is kept as its message, the way native intake keeps a
 * message event. `raw` is true when Sentry kept the stack as the SDK sent it
 * (no `rawStacktrace`, so nothing was symbolicated). */
export function apiEvent(value: any): { event: Envelope; received: number; raw: boolean; releaseDropped?: boolean } {
  if(!value || typeof value!=='object' || !Array.isArray(value.entries))throw new Error('Event detail entries required');
  const exceptionEntry=value.entries.find((entry:any)=>entry?.type==='exception');
  const values=exceptionEntry?.data?.values;
  const exception=Array.isArray(values)&&values.length?values.at(-1):undefined;
  if(exception!==undefined&&(!exception||typeof exception!=='object'))throw new Error('Exception event detail required');
  const stack=exception?.stacktrace??exception?.rawStacktrace;
  const frames=Array.isArray(stack?.frames)?stack.frames.map((frame:any)=>({filename:frame.filename,abs_path:frame.absPath,lineno:frame.lineNo,colno:frame.colNo,function:frame.function})):[];
  const breadcrumbs=value.entries.find((entry:any)=>entry?.type==='breadcrumbs')?.data?.values;
  const environmentTags=Array.isArray(value.tags)?value.tags.filter((tag:any)=>tag?.key==='environment').map((tag:any)=>tag.value):[];
  if(new Set(environmentTags).size>1 || value.environment && environmentTags.some((environment:any)=>environment!==value.environment))throw new Error('Conflicting exported environment');
  const tags=Array.isArray(value.tags)?value.tags.flatMap((tag:any)=>
    importableTag(tag)?[[tag.key,tag.value]]:[]):[];
  const tagValues=new Map<string,string>();
  for(const [key,val] of tags){
    if(tagValues.has(key)&&tagValues.get(key)!==val)throw new Error('Conflicting values for one event tag');
    tagValues.set(key,val);
  }
  const release=typeof value.release==='object'?value.release?.version:value.release;
  const level=typeof value.level==='string'?value.level:tagValues.get('level');
  for(const [key,field] of [['release',release],['dist',value.dist],['level',level]] as const){
    if(field!=null&&tagValues.has(key)&&tagValues.get(key)!==field)throw new Error('Conflicting exported '+key);
  }
  const common={tags,level,event_id:value.eventID,platform:typeof value.platform==='string'&&value.platform?value.platform:undefined,release,dist:value.dist,environment:value.environment??environmentTags[0],breadcrumbs};
  const event=convertSentry(exception
    ? {...common,exception:{values:[{type:exception.type,value:exception.value,...frames.length?{stacktrace:{frames}}:{}}]}}
    : {...common,message:messageOf(value)},undefined,undefined,undefined,true);
  const received=Date.parse(value.dateCreated??value.dateReceived);
  if(!Number.isSafeInteger(received)||received<0)throw new Error('Event detail timestamp required');
  return {event,received,raw:!(exception?.rawStacktrace&&stack===exception.stacktrace)&&frames.length>0};
}
/** The text Sentry shows for an event without an exception: its message entry,
 * else its own message, else its title (a CSP report's "Blocked 'script' from …"). */
function messageOf(value: any): string {
  const entry=value.entries.find((row:any)=>row?.type==='message')?.data;
  for(const text of [entry?.formatted,entry?.message,value.message,value.title])if(typeof text==='string'&&text.trim())return text;
  throw new Error('Event detail has no exception or message');
}
