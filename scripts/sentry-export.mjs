#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { removeCredentials, assertNoCredentials, reflectedCredentialMatcher } from '../src/modules/import-kit/src/provenance/credentials.ts';
import { parseJson } from '../src/modules/import-kit/src/readers/json.ts';
import { projectHistory, projectIndex } from './sentry-projects.mjs';
import { prepareSentryScrubNotes } from './sentry-export-scrub-notes.mjs';

export const schema = 'sentry-web-api-0-capture-v1';
export const bytesOf = value => Buffer.byteLength(JSON.stringify(value));
export const digest = value => createHash('sha256').update(value).digest('hex');
/** The import door's bound on one uploaded bundle. */
export const MAX_PART_BYTES = 2 * 1024 * 1024;
/** Each part plans in one request; a smaller part is a shorter plan step. */
export const DEFAULT_PART_BYTES = 256 * 1024;
/** The import door's bound on the records one bundle parses into, the manifest included. */
export const MAX_PART_RECORDS = 1000;
const MAX_CAPTURE_BYTES = 64 * 1024 * 1024;
const fail = code => { throw new Error(`Sentry capture refused: ${code}`); };
const cursorOf = url => url.searchParams.get('cursor');
/** Sentry's opaque next cursor comes from Link, only when results=true. Never fetch a supplied host. */
export function nextPage(link, current) {
  if (typeof link !== 'string' || link.length > 8192) fail('invalid_link');
  const links = link.split(/,\s*(?=<)/).map(part => {
    const match = /^\s*<([^>]+)>\s*((?:;\s*[\w]+="[^"]*")*)\s*$/.exec(part);
    if (!match) fail('invalid_link');
    const params = Object.fromEntries([...match[2].matchAll(/;\s*(\w+)="([^"]*)"/g)].map(m => [m[1],m[2]]));
    return {url:match[1],...params};
  }).filter(row => row.rel === 'next');
  if (links.length !== 1 || !['true','false'].includes(links[0].results)) fail('next_link_required');
  const next = links[0], url = new URL(next.url,current), here = new URL(current);
  if (url.origin !== here.origin || url.pathname !== here.pathname || url.username || url.password || url.hash) fail('cross_scope_link');
  if (!cursorOf(url) || next.cursor !== cursorOf(url)) fail('cursor_link_mismatch');
  const query = u => [...u.searchParams].filter(([key])=>key!=='cursor').sort();
  if (JSON.stringify(query(url)) !== JSON.stringify(query(here))) fail('query_changed');
  return next.results === 'true' ? url : null;
}
const family = kind => ['keys','ownership'].includes(kind) ? kind : ['teams','members','team-members'].includes(kind) ? 'roster' : ['rules','workflows','detectors'].includes(kind) ? 'alerts' : kind;
export const endpoints = (org,project,team) => ({
  projects:`/api/0/organizations/${org}/projects/`, releases:`/api/0/organizations/${org}/releases/`,
  teams:`/api/0/organizations/${org}/teams/`, members:`/api/0/organizations/${org}/members/`,
  'team-members':`/api/0/teams/${org}/${team}/members/`, rules:`/api/0/projects/${org}/${project}/rules/`,
  workflows:`/api/0/organizations/${org}/workflows/`, detectors:`/api/0/organizations/${org}/detectors/`,
  keys:`/api/0/projects/${org}/${project}/keys/`, ownership:`/api/0/projects/${org}/${project}/ownership/`,
  issues:`/api/0/projects/${org}/${project}/issues/`, events:`/api/0/projects/${org}/${project}/events/`,
});
function checkEndpoint(kind,project,team,url,org) {
  const expected=endpoints(encodeURIComponent(org),project===null?'':encodeURIComponent(project),encodeURIComponent(team))[kind];
  if (kind==='team-members' ? typeof team!=='string'||!team.trim() : team!==undefined) fail('unsupported_team_scope');
  if (!expected || (['keys','ownership','issues','events','rules'].includes(kind) ? !project : project!==null)) fail('unsupported_collection_scope');
  if (kind==='events') {
    if (!url.pathname.startsWith(expected) || !/^[a-f0-9]{32}\/$/.test(url.pathname.slice(expected.length))) fail('event_detail_required');
  } else if (url.pathname!==expected) fail('endpoint_mismatch');
  if (url.username || url.password || url.hash) fail('endpoint_credentials');
  for(const key of url.searchParams.keys())if(!['cursor','per_page','query','start','end','statsPeriod'].includes(key))fail('unsupported_query');
  const size=url.searchParams.get('per_page');if(size!==null&&(!/^[1-9][0-9]*$/.test(size)||Number(size)>100))fail('page_size');
  if(kind==='issues'&&url.searchParams.get('query')!=='')fail('all_issue_states_required');
}
/** Offline, bounded response capture adapter. It makes no provider calls and never accepts auth headers. */
export function exportCapture(capture, {projectIds, listProjects = false} = {}) {
  const selecting = projectIds !== undefined || listProjects;
  let captureOrigin;
  if(capture?.schema!==schema || !Array.isArray(capture.collections) || !capture.collections.length || capture.collections.length>100)fail('schema');
  const organization=capture.organization;
  if(!organization||typeof organization.slug!=='string'||!organization.slug||organization.slug.length>200)fail('organization');
  const output={format:'spool-sentry-org-export',version:1,organization,...capture.viewerMemberId===undefined?{}:{viewerMemberId:capture.viewerMemberId},window:capture.window,collections:[],omissions:capture.omissions??[]};
  const inventory=[],redactions=[],cleanPages=new Map(),secrets=[];let totalBytes=0;
 // Gather removals across the entire capture before projecting any page: a
 // credential from a later response must not survive in an earlier one.
 for(const collection of capture.collections){
  if(!Array.isArray(collection.responses))fail('response_pages');
  for(const page of collection.responses){
   if(typeof page?.body!=='string')fail('http_response');
   totalBytes+=Buffer.byteLength(page.body);if(totalBytes>MAX_CAPTURE_BYTES)fail('capture_byte_limit');
   let response;try{response=selecting ? parseJson(page.body,{artifact:'capture'}) : JSON.parse(page.body)}catch{fail('invalid_json')}
   if(collection.kind==='events')prepareSentryScrubNotes(response?._meta);
   // Sentry names a client key by its public key, which is removed below. A
   // digest keeps two keys of a project apart, and the same in a later capture.
   if(collection.kind==='keys'&&Array.isArray(response))for(const key of response){
    if(typeof key?.id==='string'&&key.id===key.public)key.id='key-'+digest(key.id).slice(0,32);
   }
   const clean=removeCredentials(response);
   if(collection.kind==='events' && clean.value && Object.hasOwn(clean.value,'_meta')){
     delete clean.value._meta;
   }
   cleanPages.set(page,{response,clean});secrets.push(...clean.secrets);
  }
 }
 const reflected=reflectedCredentialMatcher([...new Set(secrets)]);
  for(const collection of capture.collections) {
    const {kind,project,team}=collection;
    const scope=team===undefined?{kind,project}:{kind,project,team};
    const previous=output.collections.findIndex(c=>c.kind===kind&&c.project===project&&c.team===team);
    if(previous>=0&&kind!=='events')fail('duplicate_collection');
    const offset=previous<0?0:output.collections[previous].pages[0].response.length;
    if(!Array.isArray(collection.responses)||!collection.responses.length||collection.responses.length>(kind==='events'?1000:100))fail('response_pages');
    let expected=null, origin=null; const seen=new Set(),pages=[];
    for(const [index,page] of collection.responses.entries()) {
      if(typeof page.body!=='string'||typeof page.url!=='string'||page.status!==200)fail('http_response');
      const url=new URL(page.url);checkEndpoint(kind,project,team,url,organization.slug);
      if (selecting) {
        captureOrigin ??= url.origin;
        if (!['https:','http:'].includes(url.protocol) || url.origin !== captureOrigin) fail('capture_origin_mismatch');
        if (new Set(url.searchParams.keys()).size !== url.searchParams.size) fail('ambiguous_query');
        if (kind !== 'events' && index && (!cursorOf(url) || pages.some(p => p.cursor === cursorOf(url)))) fail('repeated_cursor');
      }
      origin??=url.origin;if(url.origin!==origin)fail('origin_changed');
      if(seen.has(url.href))fail('repeated_page');seen.add(url.href);
      if(kind==='events'&&url.pathname.split('/').at(-2)!==cleanPages.get(page).response?.eventID)fail('event_detail_id_mismatch');
      if(kind!=='events'&&(index===0 ? cursorOf(url)!==null : url.href!==expected?.href))fail('broken_page_chain');
      const {response,clean}=cleanPages.get(page);
      if(['ownership','events'].includes(kind) ? !response||Array.isArray(response)||typeof response!=='object' : !Array.isArray(response))fail('response_shape');
      if(Array.isArray(response)&&response.length>100)fail('response_page_size');
      let next=null;
      if(kind!=='ownership'&&kind!=='events')next=nextPage(page.link,url);
      if(kind!=='events'&&(index===collection.responses.length-1)!==(next===null))fail('incomplete_page_chain');
      // URL userinfo can repeat in public-key/loader fields as well as secret fields.
      // Remove every reflection, including encoded forms, before constructing custody.
      const screen=(v,path='')=>{
        if(typeof v==='string'&&reflected(v)){clean.removed.push({path,field:{kind:'reflected'}});return '[removed]'}
        if(Array.isArray(v))return v.map((child,i)=>screen(child,path+'/'+i));
        if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([key,child])=>{
          if(reflected(key))fail('reflected_credential_key');
          return [key,screen(child,path+'/'+key.replaceAll('~','~0').replaceAll('/','~1'))];
        }));
        return v;
      };
      clean.value=screen(clean.value);assertNoCredentials(clean.value);
      const base=`/collections/${previous<0?output.collections.length:previous}/pages/${kind==='events'?0:index}/response`;
      for(const item of clean.removed)redactions.push({path:base+(kind==='ownership'?'/0':kind==='events'?`/${offset+index}`:'')+item.path,disposition:'redacted',reason:'Credential removed before upload; original value is not retained.'});
      const rows=['ownership','events'].includes(kind)?[clean.value]:clean.value;
      const sanitizedBody=JSON.stringify(clean.value);
      inventory.push({...scope,family:family(kind),page:offset+index,cursor:cursorOf(url),nextCursor:next?cursorOf(next):null,
        records:rows.length,sourceBytes:Buffer.byteLength(page.body),sourceSha256:digest(page.body),
        sanitizedBytes:Buffer.byteLength(sanitizedBody),sanitizedSha256:digest(sanitizedBody)});
      pages.push({cursor:index===0?null:cursorOf(url),nextCursor:next?cursorOf(next):null,response:rows});expected=next;
    }
    // Event details are distinct singleton responses; gather them into the existing event collection.
    if(previous>=0)output.collections[previous].pages[0].response.push(...pages.flatMap(p=>p.response));
    else output.collections.push({...scope,pages:kind==='events'?[{cursor:null,nextCursor:null,response:pages.flatMap(p=>p.response)}]:pages});
  }
  // Evidence travels in the checked manifest; there are no raw response URLs or headers in custody.
  output.capture={schema,inventory,redactions};
  if(reflected(JSON.stringify(output)))fail('reflected_credential_metadata');
  assertNoCredentials(output);
  if (listProjects) {
    if (projectIds !== undefined) fail('choose_list_or_export');
    const {id,slug,region} = organization;
    return {organization:{id,slug,region},projects:projectIndex(output).list};
  }
  if (selecting) {
    const bundle = projectHistory(output,projectIds);
    assertNoCredentials(bundle);
    return {bundle,receipt:{schema,synthetic:capture.synthetic===true,organization:bundle.organization,
      projects:projectIndex(bundle).list,bundleBytes:bytesOf(bundle)}};
  }
  return {bundle:output,receipt:{schema,synthetic:capture.synthetic===true,inventory,redactions,
    sourceBytes:inventory.reduce((n,p)=>n+p.sourceBytes,0),sanitizedBytes:inventory.reduce((n,p)=>n+p.sanitizedBytes,0),bundleBytes:bytesOf(output)}};
}
const page = response => [{cursor:null,nextCursor:null,response}];
const releaseVersion = event => typeof event?.release==='object'&&event.release!==null ? event.release.version : event?.release;
/** Cut a whole export into self-contained parts of at most `partBytes` each
 * (one unit over it still stands alone, up to the door's 2 MiB). Every part
 * holds the organization's projects and releases, so release order and
 * membership are the same in each; the people, keys, ownership and alert
 * collections go in the first. Each issue travels with its own events, so its
 * count and its latest event arrive together. `builds` names every release's
 * distributions across the whole export, so a release maps the same in every part.
 * An export that fits in one part is returned unchanged. */
export function splitBundle(bundle, {partBytes = DEFAULT_PART_BYTES} = {}) {
  if(!Number.isSafeInteger(partBytes)||partBytes<1||partBytes>MAX_PART_BYTES)fail('part_bytes');
  const records=part=>1+part.collections.reduce((n,c)=>n+c.pages.reduce((m,p)=>m+p.response.length,0),0);
  if(bytesOf(bundle)<=partBytes&&records(bundle)<=MAX_PART_RECORDS)return [bundle];
  const {capture,collections,...head}=bundle;
  const shared=collections.filter(c=>['projects','releases'].includes(c.kind));
  const first=collections.filter(c=>!['projects','releases','issues','events'].includes(c.kind));
  const builds=new Map(),units=[];
  for(const {project} of collections.filter(c=>c.kind==='issues'||c.kind==='events').filter((c,i,all)=>all.findIndex(o=>o.project===c.project)===i)){
    const issues=collections.find(c=>c.kind==='issues'&&c.project===project)?.pages.flatMap(p=>p.response)??[];
    const events=collections.find(c=>c.kind==='events'&&c.project===project)?.pages.flatMap(p=>p.response)??[];
    // Declare only what a whole bundle's mapping would count: events of an
    // exported issue whose distribution Spool accepts.
    const issueIds=new Set(issues.map(issue=>String(issue?.id)));
    for(const event of events){
      const version=releaseVersion(event),dist=event?.dist??null;
      if(typeof version!=='string'||!issueIds.has(String(event?.groupID))||dist!==null&&(typeof dist!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(dist)))continue;
      const key=JSON.stringify([project,version]);if(!builds.has(key))builds.set(key,new Set());builds.get(key).add(dist);
    }
    const byIssue=new Map();
    for(const issue of issues){const id=String(issue?.id);if(!byIssue.has(id))byIssue.set(id,{project,issues:[],events:[]});byIssue.get(id).issues.push(issue)}
    for(const event of events){const unit=byIssue.get(String(event?.groupID));if(unit)unit.events.push(event);else units.push({project,issues:[],events:[event]})}
    units.push(...byIssue.values());
  }
  const declared=[...builds].map(([key,dists])=>[...JSON.parse(key),[...dists].sort((a,b)=>String(a).localeCompare(String(b)))]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const bundleSha256=digest(JSON.stringify(bundle));
  const build=(index,members)=>{
    const projects=[...new Set(members.map(u=>u.project))],grouped=[];
    for(const project of projects){
      const own=members.filter(u=>u.project===project),issues=own.flatMap(u=>u.issues),events=own.flatMap(u=>u.events);
      if(issues.length)grouped.push({kind:'issues',project,pages:page(issues)});
      if(events.length)grouped.push({kind:'events',project,pages:page(events)});
    }
    return {...head,part:{index,total:0,bundleSha256,builds:declared},collections:[...shared,...index===1?first:[],...grouped]};
  };
  const over=part=>bytesOf(part)>partBytes||records(part)>MAX_PART_RECORDS;
  const parts=[];let members=[];
  for(const unit of units){
    if(members.length&&over(build(parts.length+1,[...members,unit]))){parts.push(build(parts.length+1,members));members=[]}
    members.push(unit);
  }
  if(members.length||!parts.length)parts.push(build(parts.length+1,members));
  for(const part of parts){part.part.total=parts.length;if(bytesOf(part)>MAX_PART_BYTES)fail('part_byte_limit');if(records(part)>MAX_PART_RECORDS)fail('part_record_limit')}
  return parts;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const paths = [], ids = [];
  let listProjects = false, limit;
  const usage = () => { throw new Error('Usage: node scripts/sentry-export.mjs CAPTURE.json --list-projects or CAPTURE.json BUNDLE_DIRECTORY RECEIPT.json [--project-id ID ...] [--part-bytes N]'); };
  const args = process.argv.slice(2);
  while (args.length) {
    const option = args.shift();
    if (option === '--list-projects' && !listProjects) listProjects = true;
    else if (option === '--part-bytes' && limit === undefined && args.length) limit = Number(args.shift());
    else if (option === '--project-id' && args[0] && !args[0].startsWith('-')) ids.push(args.shift());
    else if (!option || option.startsWith('-')) usage();
    else paths.push(option);
  }
  if (listProjects ? paths.length !== 1 || ids.length || limit !== undefined : paths.length !== 3) usage();
  const [input,output,receipt] = paths, partBytes = limit ?? DEFAULT_PART_BYTES;
  const data=await readFile(input);if(data.length>MAX_CAPTURE_BYTES+8*1024*1024)fail('capture_file_limit');
  const json = new TextDecoder('utf-8',{fatal:true}).decode(data);
  const capture = ids.length || listProjects ? parseJson(json,{artifact:'capture'}) : JSON.parse(json);
  const result = exportCapture(capture,{listProjects,projectIds:ids.length ? ids : undefined});
  if (listProjects) console.log(JSON.stringify(result,null,2));
  else await writeParts(result,output,receipt,partBytes);
}
async function writeParts(result,output,receipt,partBytes) {
  const parts=splitBundle(result.bundle,{partBytes});
  await mkdir(output,{mode:0o700});
  const written=[];
  for(const [index,part] of parts.entries()){
    const name=`part-${String(index+1).padStart(3,'0')}.json`,body=JSON.stringify(part);
    await writeFile(join(output,name),body,{mode:0o600,flag:'wx'});
    const rows=kind=>part.collections.filter(c=>c.kind===kind).flatMap(c=>c.pages.flatMap(p=>p.response)).length;
    written.push({file:name,bytes:Buffer.byteLength(body),sha256:digest(body),issues:rows('issues'),events:rows('events')});
  }
  await writeFile(receipt,JSON.stringify({...result.receipt,bundleSha256:digest(JSON.stringify(result.bundle)),parts:written},null,2)+'\n',{mode:0o600,flag:'wx'});
}
