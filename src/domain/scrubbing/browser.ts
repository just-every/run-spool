import {validIpRange} from '../filters/network';
import {identityField,type FieldRef} from './selectors';

// These are capture hints, never authorization. In particular, browser SDK
// envelopes can reach a tunnel without either browser header.
export function browserError(request:Request,event:any,header?:{sdk?:{name?:string}}){
 const platform=header ? event.platform : event?.language;
 if(platform!=null&&platform!=='javascript')return false;
 const sdk=event?.sdk?.name??header?.sdk?.name;
 if(typeof sdk==='string'){
  if(/^sentry\.javascript\.(node|bun|deno|cloudflare|react-native|vercel-edge)(\.|$)/i.test(sdk))return false;
  if(/^sentry\.javascript\.(browser|react|vue|angular|svelte|ember|gatsby|solid)(\.|$)/i.test(sdk))return true;
 }
 return request.headers.has('origin')||request.headers.has('referer');
}

// Limit candidate length and validate before replacing, so ordinary times
// and stack coordinates survive. Keep an IP-hosted frame a usable URL.
const literal=/(?:[\da-f]{0,4}:){2,8}(?:(?:\d{1,3}\.){3}\d{1,3}|[\da-f]{0,4})|(?:\d{1,3}\.){3}\d{1,3}/gi;
export function maskAddresses(text:string){
 return text.replace(literal,part=>{
  if(validIpRange(part))return 'ip.invalid';
  if(part.startsWith(':')&&validIpRange(part.slice(1)))return ':ip.invalid';
  if(part.endsWith(':')&&validIpRange(part.slice(0,-1)))return 'ip.invalid:';
  return part;
 }).replaceAll('[ip.invalid]','ip.invalid');
}

export function scrubBrowserIps(document:unknown,changed:(ref:FieldRef)=>void){
 function visit(node:unknown,path:string,depth:number){
  if(!node||typeof node!=='object')return;
  if(depth>64)throw new Error('Browser event nesting limit');
  for(const [key,value] of Object.entries(node)){
   const next=path?path+'.'+key:key;
   if(identityField(next)||next==='dist')continue;
   if(next==='user.ip_address'){
    delete (node as Record<string,unknown>)[key];
   }else if(typeof value==='string'){
    const clean=maskAddresses(value);
    if(clean===value)continue;
    if(path==='user')delete (node as Record<string,unknown>)[key];
    else (node as Record<string,unknown>)[key]=clean;
   }else{
    visit(value,next,depth+1);
    continue;
   }
   changed({parent:node as Record<string,unknown>,key,path:next});
  }
 }
 visit(document,'',0);
}
