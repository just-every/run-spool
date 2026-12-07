import type { ManagedBindings } from '../../editor/bindings';
import type { Json, ParsedRecord } from '../../modules/import-kit/src/types';
import { canonicalJson } from '../../modules/import-kit/src/provenance/identity';
import { parseJson } from '../../modules/import-kit/src/readers/json';
import { mismatch, unavailable } from './retained-copy';

type ObjectValue = {[key:string]:Json};
export type SourcePrincipal = {business:string;installation:string};
export type ReadAccount = SourcePrincipal & {organization:string;organizationId:string;region:'us'|'de'};
const record = (value:unknown):value is ObjectValue => !!value && typeof value==='object' && !Array.isArray(value);

export function readAccount(env:Pick<ManagedBindings,'SPOOL_SENTRY_READ_SOURCE'|'SPOOL_SENTRY_READ_TOKEN'>, principal:SourcePrincipal):ReadAccount {
 let account;
 try { account=JSON.parse(env.SPOOL_SENTRY_READ_SOURCE??'null'); } catch { unavailable(); }
 if (!account || !principal.business || !principal.installation || account.business!==principal.business ||
     account.installation!==principal.installation || !/^[a-z0-9][a-z0-9-]{0,199}$/.test(account.organization??'') ||
     typeof account.organizationId!=='string' || !account.organizationId || !['us','de'].includes(account.region) ||
     !env.SPOOL_SENTRY_READ_TOKEN || /\s/.test(env.SPOOL_SENTRY_READ_TOKEN)) unavailable();
 return account;
}

// Only server-selected HTTPS origins and fixed Sentry API paths receive the token.
// Resource IDs cannot change the path hierarchy or normalize to a dot segment.
function segment(value:unknown) {
 if (typeof value!=='string' || !value || value==='.' || value==='..' || value.length>200 || /[%/\\?#\u0000-\u001f]/.test(value)) unavailable();
 return encodeURIComponent(value);
}

async function providerRead(url:string, token:string) {
 const limit=2*1024*1024;
 try {
  const response=await fetch(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},
   redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if (response.status!==200 || !response.body || Number(response.headers.get('Content-Length'))>limit) {
   await response.body?.cancel();
   unavailable();
  }
  const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,body='';
  for (;;) {
   const next=await reader.read();
   if (next.done) break;
   size+=next.value.byteLength;
   if (size>limit) { await reader.cancel(); unavailable(); }
   body+=decoder.decode(next.value,{stream:true});
  }
  const value=parseJson(body+decoder.decode(),{artifact:'sentry-read'});
  return {value,link:response.headers.get('Link')};
 } catch { unavailable(); }
}

/** Detail endpoints may carry more fields than the original list endpoint.
 * Project the actual response through EVERY captured field. Never select only
 * an ID, a counter, or the native mapper's smaller subset. */
function equivalentFields(expected:Json, observed:Json|undefined):Json {
 if (Array.isArray(expected)) {
  if (!Array.isArray(observed) || observed.length!==expected.length) mismatch();
  return expected.map((value,i)=>equivalentFields(value,observed[i]));
 }
 if (record(expected)) {
  if (!record(observed)) mismatch();
  return Object.fromEntries(Object.entries(expected).map(([key,value])=>{
   if (!Object.hasOwn(observed,key)) mismatch();
   return [key,equivalentFields(value,observed[key])];
  }));
 }
 if (observed!==expected) mismatch();
 return observed;
}

// Re-read roster and rule rows from their original API collection. This also
// observes restrictions added since the capture, including a newly present
// SSO flag. Team membership must come from that exact team's member list.
type CollectionRow = {row:ParsedRecord;data:ObjectValue};
async function verifyCollection(url:string, rows:CollectionRow[], token:string, authorize:()=>Promise<void>,
 urls:Map<string,string>, budget:{pages:number}) {
 const pending=new Map(rows.map(r=>[String(r.data.id),r]));
 if (pending.size!==rows.length) mismatch();
 const seen=new Set<string>();
 let next=new URL(url);
 while (pending.size) {
  if (budget.pages--<=0 || seen.has(next.href)) unavailable();
  seen.add(next.href);
  await authorize();
  const {value,link}=await providerRead(next.href,token);
  if (!Array.isArray(value) || value.length>100) unavailable();
  for (const item of value) {
   if (!record(item)) unavailable();
   const match=pending.get(String(item.id));
   if (!match) continue;
   if (canonicalJson(match.data)!==canonicalJson(item)) mismatch();
   urls.set(JSON.stringify([match.row.kind,match.row.sourceId]),url+'#'+segment(String(item.id)));
   pending.delete(String(item.id));
  }
  if (!pending.size) return;
  // Use only the cursor. A provider-supplied URL never receives credentials.
  const links=(link??'').split(/,\s*(?=<)/).filter(s=>/;\s*rel="next"/.test(s));
  if (links.length!==1 || !/;\s*results="true"/.test(links[0])) unavailable();
  const cursor=/;\s*cursor="([^"\s]{1,256})"/.exec(links[0])?.[1];
  if (!cursor) unavailable();
  next=new URL(url);
  next.searchParams.set('cursor',cursor);
 }
}

export async function verifySentrySources(records:ParsedRecord[], account:ReadAccount, token:string, authorize:()=>Promise<void>) {
 const root='https://'+account.region+'.sentry.io/api/0/', org='organizations/'+segment(account.organization)+'/';
 const manifest=records.find(r=>r.kind==='manifest')?.payload;
 if (!record(manifest) || !record(manifest.organization) || manifest.organization.slug!==account.organization ||
     manifest.organization.id!==account.organizationId || manifest.organization.region!==account.region) mismatch();
 const expected=records.filter(r=>r.kind!=='manifest');
 if (expected.length>40 || !expected.length) unavailable();
 const collections=new Map<string,CollectionRow[]>();
 const selected=expected.flatMap(row=>{
  const payload=row.payload;
  if (!record(payload) || payload.organization!==account.organization || !record(payload.data)) mismatch();
  const data=payload.data;
  let path:string;
  const scopedProject=()=> 'projects/'+segment(account.organization)+'/'+segment(payload.project)+'/';
  const collection=() => {
   switch (row.kind) {
    case 'members': case 'teams': case 'workflows': case 'detectors':
     if (payload.project!==null) mismatch();
     return org+row.kind+'/';
    case 'team-members': return 'teams/'+segment(account.organization)+'/'+segment(payload.team)+'/members/';
    case 'rules': return scopedProject()+'rules/';
    default: return null;
   }
  };
  const list=collection();
  if (list) {
   if (!(typeof data.id==='string' && data.id || Number.isSafeInteger(data.id))) mismatch();
   const url=root+list;
   const group=collections.get(url)??[];
   group.push({row,data});
   collections.set(url,group);
   return [];
  }
  switch (row.kind) {
   case 'ownership': path=scopedProject()+'ownership/'; break;
   case 'projects': path='projects/'+segment(account.organization)+'/'+segment(data.slug)+'/'; break;
   case 'issues': path=org+'issues/'+segment(data.id)+'/'; break;
   case 'releases': path=org+'releases/'+segment(data.version)+'/'; break;
   case 'events':
    if (typeof data.eventID!=='string' || !/^[0-9a-f]{32}$/i.test(data.eventID)) mismatch();
    path='projects/'+segment(account.organization)+'/'+segment(payload.project)+'/events/'+data.eventID+'/';
    break;
   default: unavailable();
  }
  return [{row,payload,data,url:root+path}];
 });
 await authorize();
 const {value:organization}=await providerRead(root+org,token);
 const {region,...identity}=manifest.organization;
 equivalentFields(identity,organization);
 const urls=new Map<string,string>();
 const budget={pages:40};
 for (const [url,rows] of collections) await verifyCollection(url,rows,token,authorize,urls,budget);
 for (let i=0;i<selected.length;i+=4) {
  await authorize();
  await Promise.all(selected.slice(i,i+4).map(async ({row,payload,data,url})=>{
   const {value:observed}=await providerRead(url,token);
   if (!record(observed)) unavailable();
   if (row.kind==='issues' && (!record(observed.project) || observed.project.slug!==payload.project)) mismatch();
   if (row.kind==='ownership' && canonicalJson(data)!==canonicalJson(observed)) mismatch();
   // Include every saved source field, including extensions unknown to Spool.
   payload.data=equivalentFields(data,observed);
   urls.set(JSON.stringify([row.kind,row.sourceId]),url);
  }));
 }
 return urls;
}
