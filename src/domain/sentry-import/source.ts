import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity.ts';
import { sentryRuleKinds } from './alert-rules';
import { importableTag } from './event';
import { sentryIssueLabel } from './issue-label';
import { decisionFields } from './issue-decision';
import type { Json, ParsedRecord } from '../../modules/import-kit/src/types.ts';
export const importFormat = 'spool-sentry-org-export';
// Re-plan earlier mappings when a catch-up brings richer evidence or roster state.
export const mappingVersion = 'spool-sentry-org-v9';
export function sourceText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 200 || /[\u0000-\u001f]/.test(value)) throw new Error(`Invalid ${field}`);
  return value;
}
/** Sentry titles have no length limit; Spool's issue title has 200 characters.
 * Control characters become spaces and a longer title keeps its first 199
 * characters and an ellipsis. `full` is set only when the title changed. */
export function issueTitle(value: unknown): { title: string; full?: string } {
  if (typeof value !== 'string' || !value.trim() || value.length > 65536) throw new Error('Invalid issue title');
  const plain = value.replace(/[\u0000-\u001f\u007f]+/g, ' ');
  if (plain.length <= 200) return plain === value ? { title: value } : { title: plain, full: value };
  const cut = /[\ud800-\udbff]/.test(plain[198]) ? 198 : 199;
  return { title: plain.slice(0, cut) + '\u2026', full: value };
}
/** One part of an export too large for one bundle: its place, the whole
 * sanitized export it was cut from (the exporter's receipt holds that export's
 * capture inventory) and every release's distributions across that export
 * (`[project slug, release version, [dist or null]]`). */
function validatePart(part: any) {
  fields(part, ['index', 'total', 'bundleSha256', 'builds']);
  if (!Number.isSafeInteger(part.total) || part.total < 1 || part.total > 1000 || !Number.isSafeInteger(part.index) || part.index < 1 || part.index > part.total || typeof part.bundleSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(part.bundleSha256)) throw new Error('Invalid export part');
  const text = (value: unknown, limit: number) => typeof value === 'string' && value.length > 0 && value.length <= limit;
  if (!Array.isArray(part.builds) || part.builds.length > 10000 || part.builds.some((row: any) => !Array.isArray(row) || row.length !== 3 || !text(row[0], 200) || !text(row[1], 200)
    || !Array.isArray(row[2]) || !row[2].length || row[2].length > 100 || row[2].some((dist: unknown) => dist !== null && !text(dist, 100)))) throw new Error('Invalid export part');
}
function fields(value: any, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key=>!allowed.includes(key))) throw new Error('Unsupported bundle shape');
}
export function parseSentryOrganization(value: Json, exploreCsv = false): ParsedRecord[] {
    const bundle = value as any;
    fields(bundle,['format','version','organization','window','collections','omissions','capture','part','viewerMemberId']);
    if (bundle.format !== importFormat || bundle.version !== 1) throw new Error('Unsupported organization bundle format');
    fields(bundle.organization,['id','slug','region','name']); if(bundle.organization.name!==undefined)sourceText(bundle.organization.name,'organization name'); fields(bundle.window,['start','end']);
    const organization = sourceText(bundle.organization.slug,'organization'); sourceText(bundle.organization.id,'organization id');
    if (!['us','de','self-hosted'].includes(bundle.organization.region) && !(exploreCsv && bundle.organization.region === 'unknown')) throw new Error('Invalid region');
    const viewerMemberId=bundle.viewerMemberId===undefined?undefined:sourceText(bundle.viewerMemberId,'capture viewer membership');
    const start=Date.parse(bundle.window.start),end=Date.parse(bundle.window.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start>end) throw new Error('Invalid export window');
    if (!Array.isArray(bundle.collections) || !bundle.collections.length || bundle.collections.length>100 || !Array.isArray(bundle.omissions) || bundle.omissions.some((s:any)=>typeof s!=='string' || s.length>500)) throw new Error('Invalid collections or omissions');
    if(bundle.capture!==undefined&&bundle.part!==undefined)throw new Error('An export part carries no capture inventory');
    if(bundle.capture!==undefined)validateCapture(bundle);
    if(bundle.part!==undefined)validatePart(bundle.part);
    // Every record names the mapping that reads it, so a mapping change re-plans
    // each record once, in whichever part of a catch-up it arrives.
    const records: ParsedRecord[]=[{kind:'manifest',sourceId:organization,payload:{organization:bundle.organization,...viewerMemberId?{viewerMemberId}:{},window:bundle.window,omissions:bundle.omissions,...bundle.capture?{capture:bundle.capture}:{},...bundle.part?{part:bundle.part}:{},mapping:mappingVersion},pointer:''}];
    const collectionKeys=new Set<string>();
    for (const [collectionIndex,collection] of bundle.collections.entries()) {
      fields(collection,['kind','project','team','pages']);
      const kind=sourceText(collection.kind,'collection kind');
      const project=collection.project===null ? null : sourceText(collection.project,'collection project');
      if (['issues','events','keys','ownership','rules'].includes(kind) && !project || ['projects','releases','members','teams','team-members'].includes(kind) && project!==null) throw new Error('Collection scope mismatch');
      const team=kind==='team-members'?sourceText(collection.team,'team slug'):null;
      if(kind!=='team-members'&&collection.team!==undefined)throw new Error('Unexpected team scope');
      const key=JSON.stringify([kind,project,team]); if(collectionKeys.has(key))throw new Error('Duplicate collection');collectionKeys.add(key);
      if(!Array.isArray(collection.pages)||!collection.pages.length||collection.pages.length>100)throw new Error('Invalid pages');
      let expected: string|null=null; const cursors=new Set<string|null>();
      for (const [pageIndex,page] of collection.pages.entries()) {
        fields(page,['cursor','nextCursor','response']);
        if(cursors.has(page.cursor))throw new Error('Repeated page cursor');cursors.add(page.cursor);
        if(page.cursor!==expected || (page.nextCursor!==null && (typeof page.nextCursor!=='string'||!page.nextCursor||page.nextCursor===page.cursor)) || !Array.isArray(page.response))throw new Error('Broken page chain');
        if(pageIndex<collection.pages.length-1 && page.nextCursor===null || pageIndex===collection.pages.length-1 && page.nextCursor!==null)throw new Error('Incomplete page chain');
        expected=page.nextCursor;
        for (const [rowIndex,row] of page.response.entries()) {
          if(!row || typeof row!=='object'||Array.isArray(row))throw new Error('Invalid API record');
          if(team&&row.teamSlug!==undefined&&row.teamSlug!==team)throw new Error('Team membership scope mismatch');
          const pointer = `/collections/${collectionIndex}/pages/${pageIndex}/response/${rowIndex}`;
          const ruleIdentity = typeof row.id === 'string' && row.id.trim() ? row.id : Number.isSafeInteger(row.id) ? String(row.id) : pointer;
          const id=sourceText(sentryRuleKinds.includes(kind) ? ruleIdentity : kind==='ownership'?project:kind==='events' ? row.eventID : kind==='releases' ? row.version : row.id,'source id');
          records.push({kind,sourceId:JSON.stringify(team?[organization,project,team,id]:[organization,project,id]),payload:{organization,project,...team?{team}:{},...kind==='issues'&&viewerMemberId?{viewerMemberId}:{},...kind==='members'&&bundle.organization.name?{organizationName:bundle.organization.name}:{},data:row,mapping:mappingVersion},pointer});
        }
      }
    }
    if(!collectionKeys.has(JSON.stringify(['projects',null,null])) || !collectionKeys.has(JSON.stringify(['releases',null,null])))throw new Error('Projects and releases collections required');
    // A part's release carries its distributions across the whole export, so it
    // maps the same in every part, and changes when they do.
    if(bundle.part)for(const record of records)if(record.kind==='releases'){const version=(record.payload as any).data.version;(record.payload as any).builds=bundle.part.builds.filter((row:any)=>row[1]===version)}
    const projects=records.filter(r=>r.kind==='projects').map(r=>(r.payload as any).data);
    const exportedProjects=projects.map(project=>project.slug);
    // A member's API row can stay identical while a team removes or promotes
    // them. Include the relationships used to propose access in catch-up hashes.
    const teams=records.filter(r=>r.kind==='teams').map(r=>(r.payload as any).data);
    const related=new Map<string,Set<string>>();
    const remember=(kind:string,id:string,value:any)=>{
      const key=JSON.stringify([kind,id]);
      if(!related.has(key))related.set(key,new Set());
      related.get(key)!.add(canonicalJson(value));
    };
    const teamScopes=new Map<string,{id:string;hash:string}>();
    for(const team of teams){
      const scopes=projects.filter(project=>
        Array.isArray(project.teams)&&project.teams.some((t:any)=>t?.id===team.id||t?.slug===team.slug)
        ||Array.isArray(team.projects)&&team.projects.some((p:any)=>p?.slug===project.slug)
      ).map(project=>project.slug).sort();
      const scope=sha256(canonicalJson([team.id,scopes]));
      teamScopes.set(team.slug,{id:team.id,hash:scope});
      remember('teams',team.id,scope);
    }
    for(const record of records.filter(r=>r.kind==='team-members')){
      const {team,data}=record.payload as any;
      const sourceTeam=teamScopes.get(team);
      remember('members',data.id,[team,sourceTeam?.hash??null,data.teamRole??null]);
      if(sourceTeam)remember('teams',sourceTeam.id,data.id);
    }
    for(const record of records)if(['members','teams','team-members'].includes(record.kind)){
      const payload=record.payload as any;
      payload.projects=exportedProjects;
      const relations=related.get(JSON.stringify([record.kind,payload.data.id]));
      if(relations)payload.relationsHash=sha256(canonicalJson([...relations].sort()));
    }
    const rank:Record<string,number>={manifest:0,projects:1,releases:2,issues:3,events:4};
    return records.sort((a,b)=>(rank[a.kind]??5)-(rank[b.kind]??5));
}

export type FieldDisposition = {path:string; disposition:'mapped'|'transformed'|'unmapped'|'rejected'|'redacted'; bytes:number; reason:string};
const escaped=(key:string)=>key.replace(/~/g,'~0').replace(/\//g,'~1');
/** Every scalar and empty container at an exact JSON pointer, including every array index. No values leave this function. */
export function sourceLeaves(value:any, path='', depth=0):{path:string;bytes:number;redacted?:boolean}[] {
 if(depth>64)throw new Error('Sentry source depth limit');
 if(value&&typeof value==='object'&&Object.keys(value).length)return Object.entries(value).flatMap(([key,child])=>sourceLeaves(child,`${path}/${escaped(key)}`,depth+1));
 return [{path,bytes:new TextEncoder().encode(JSON.stringify(value)).length,...value==='[removed]'?{redacted:true}:{}}];
}
// A source address can qualify a viewer preference only when the API
// positively reports an active, unsuspended user on a current membership.
export function canMatchViewerAddress(data:any) {
 return data.pending===false&&data.expired===false&&data.user?.isActive===true
  &&data.user.isSuspended===false&&Array.isArray(data.user.emails);
}
/** The existing API mapper's actual projection; unsupported fields never inherit a parent's mapped status. */
export function sentryFieldAccounting(kind:string,data:any,rejection:string|undefined,mapping:string|undefined):FieldDisposition[] {
 if(rejection)return sourceLeaves(data).map(({path,bytes,redacted})=>({path,bytes,disposition:redacted?'redacted':'rejected',reason:redacted?'Credential removed before upload; only an exporter marker remains.':'Record rejected; no native effects.'}));
 // Owner history reads immutable plans, including those written by older versions.
 const viewerHistory=mapping===mappingVersion||mapping==='spool-sentry-org-v8';
 const richHistory=viewerHistory||mapping==='spool-sentry-org-v7';
 const retained=new Set<string>(),changed=new Set<string>();
 const keep=(...paths:string[])=>paths.forEach(path=>retained.add('/'+path));
 const transform=(...paths:string[])=>paths.forEach(path=>changed.add('/'+path));
 if(kind==='projects'){keep('id','slug');if(richHistory&&typeof data.platform==='string'&&/^[a-z0-9.-]{1,60}$/.test(data.platform))keep('platform');transform('name','dateCreated')}
 if(kind==='releases'){
  keep('version');transform('dateCreated');
  if(Array.isArray(data.projects))data.projects.forEach((_:any,i:number)=>keep(`projects/${i}/slug`));
 }
 if(kind==='issues'){
  keep('id');transform('title','status','firstSeen','lastSeen');
  const label=sentryIssueLabel(data);
  if(label.shortId)(label.shortId===data.shortId?keep:transform)('shortId');
  if(label.count)(label.count===data.count?keep:transform)('count');
  if(richHistory&&label.userCount)transform('userCount');
  if(richHistory&&label.assignedTo)transform('assignedTo/type','assignedTo/name');
  if(mapping===mappingVersion)for(const [field,value] of decisionFields(data))for(const leaf of sourceLeaves(value))transform(field+leaf.path);
  const field=['lastRelease','release','firstRelease'].find(key=>data[key]!=null);
  if(field)transform(typeof data[field]==='object'?field+'/version':field);
 }
 if(kind==='projects'&&Array.isArray(data.teams))data.teams.forEach((_:any,i:number)=>transform(`teams/${i}/id`,`teams/${i}/slug`));
 if(kind==='members'){
  keep('id','user/id');transform('email','name','orgRole','pending','expired','dateCreated');
  if(richHistory)transform('user/isActive','user/isSuspended','user/isManaged',
   'flags/sso:linked','flags/sso:invalid','flags/idp:provisioned','flags/member-limit:restricted');
  if(viewerHistory)transform('flags/idp:role-restricted','flags/partnership:restricted');
  if(richHistory&&canMatchViewerAddress(data))data.user.emails.forEach((_:unknown,i:number)=>transform(`user/emails/${i}/email`,`user/emails/${i}/is_verified`));
  if(viewerHistory&&canMatchViewerAddress(data)&&!data.user.emails.length&&typeof data.user.email==='string')transform('user/email');
 }
 if(kind==='teams'){
  keep('id','slug','name');transform('dateCreated');
  if(Array.isArray(data.projects))data.projects.forEach((_:any,i:number)=>transform(`projects/${i}/slug`));
 }
 if(kind==='team-members')transform('id','teamRole');
 if(kind==='ownership'){
  // Exact source history is private, disabled review data. Source activation
  // flags are retained as history and never become executable native settings.
  for(const leaf of sourceLeaves(data))retained.add(leaf.path);
  transform('dateCreated','lastUpdated','isActive','autoAssignment','codeownersAutoSync');
  for(const path of changed)retained.delete(path);
 }

 if(kind==='events'){
  transform('eventID','groupID','dist','environment');
  if(richHistory&&typeof data.level==='string')transform('level');
  if(typeof data.platform==='string'&&data.platform)transform('platform');
  transform(typeof data.release==='object'?'release/version':'release');
  transform(data.dateCreated!==undefined?'dateCreated':'dateReceived');
  if(Array.isArray(data.tags))data.tags.forEach((tag:any,i:number)=>{if(richHistory?importableTag(tag):!data.environment&&tag?.key==='environment')transform(`tags/${i}/key`,`tags/${i}/value`)});
  const entries=data.entries;
  if(Array.isArray(entries)){
   const e=entries.findIndex((e:any)=>e?.type==='exception'),b=entries.findIndex((e:any)=>e?.type==='breadcrumbs');
   const values=entries[e]?.data?.values;
   if(Array.isArray(values)&&values.length){
    const i=values.length-1,p=`entries/${e}/data/values/${i}`,ex=values[i],stack=ex.stacktrace?'stacktrace':'rawStacktrace';
    transform(`entries/${e}/type`,`${p}/type`,`${p}/value`);
    const frames=ex[stack]?.frames;
    if(Array.isArray(frames))frames.forEach((frame:any,j:number)=>{
     // Shared sanitizer retains first/last 500 rich frames; the diagnostic view is separately capped at 30.
     if(frames.length>1000&&j>=500&&j<frames.length-500)return;
     for(const key of ['filename','absPath','lineNo','colNo','function'])if(frame?.[key]!==undefined)transform(`${p}/${stack}/frames/${j}/${key}`);
    });
   }
   const crumbs=entries[b]?.data?.values;
   if(Array.isArray(crumbs)){
    transform(`entries/${b}/type`);
    crumbs.forEach((crumb:any,i:number)=>{for(const key of ['type','category','level','timestamp','message','data'])if(crumb?.[key]!==undefined)for(const leaf of sourceLeaves(crumb[key]))transform(`entries/${b}/data/values/${i}/${key}${leaf.path}`)});
   }
  }
 }
 return sourceLeaves(data).map(({path,bytes,redacted})=>{
  const disposition=redacted?'redacted':retained.has(path)?'mapped':changed.has(path)?'transformed':'unmapped';
  let reason=redacted?'Credential removed before upload; only an exporter marker remains.':rejection?'Record rejected; no native effects.':disposition==='mapped'?'Retained as native identity or source provenance.':disposition==='transformed'?'Converted, scrubbed or bounded by the native historical projection.':'Not represented in native history; private source only.';
  if(disposition==='unmapped'&&!['projects','releases','issues','events','members','teams','team-members','ownership'].includes(kind))reason='Unsupported source collection; no native target or authority is created.';
  if(['members','teams','team-members','ownership'].includes(kind)&&['mapped','transformed'].includes(disposition))reason='Retained for roster or ownership review. Native membership needs separate owner admission. Source login credentials and ownership rules never activate.';
  if(disposition==='unmapped'&&kind==='events'&&path.includes('/vars/'))reason='Frame locals are not forwarded by the historical API adapter.';
  return {path,bytes,disposition,reason};
 });
}

function validateCapture(bundle:any) {
 const capture=bundle.capture;
 fields(capture,['schema','inventory','redactions']);
 if(capture.schema!=='sentry-web-api-0-capture-v1'||!Array.isArray(capture.inventory)||capture.inventory.length>2000||!Array.isArray(capture.redactions)||capture.redactions.length>10000)throw new Error('Invalid capture inventory');
 const seen=new Set<string>();
 for(const row of capture.inventory){
  fields(row,['kind','family','project','team','page','cursor','nextCursor','records','sourceBytes','sourceSha256','sanitizedBytes','sanitizedSha256']);
  const collection=bundle.collections.find((c:any)=>c.kind===row.kind&&c.project===row.project&&c.team===row.team);
  const key=JSON.stringify([row.kind,row.project,row.team??null,row.page]);
  if(!collection||seen.has(key)||!Number.isSafeInteger(row.page)||row.page<0)throw new Error('Invalid capture inventory');seen.add(key);
  const page=collection.pages[row.kind==='events'?0:row.page];
  const data=row.kind==='events'?page?.response[row.page]:row.kind==='ownership'?page?.response[0]:page?.response;
  if(data===undefined)throw new Error('Invalid capture inventory');
  if(row.kind!=='events'&&(row.cursor!==page.cursor||row.nextCursor!==page.nextCursor))throw new Error('Capture cursor mismatch');
  const body=JSON.stringify(data);
  if(row.records!==(Array.isArray(data)?data.length:1)||row.sanitizedBytes!==new TextEncoder().encode(body).length||row.sanitizedSha256!==sha256(body)||!Number.isSafeInteger(row.sourceBytes)||row.sourceBytes<0||!/^[a-f0-9]{64}$/.test(row.sourceSha256))throw new Error('Capture response mismatch');
 }
 for(const collection of bundle.collections){
  const pages=collection.kind==='events'?collection.pages[0].response.length:collection.pages.length;
  for(let page=0;page<pages;page++)if(!seen.has(JSON.stringify([collection.kind,collection.project,collection.team??null,page])))throw new Error('Incomplete capture inventory');
 }
 for(const row of capture.redactions){
  fields(row,['path','disposition','reason']);
  if(typeof row.path!=='string'||row.path.length>1000||!row.path.startsWith('/collections/')||/[\u0000-\u001f]/.test(row.path)||row.disposition!=='redacted'||row.reason!=='Credential removed before upload; original value is not retained.')throw new Error('Invalid redaction inventory');
 }
}
