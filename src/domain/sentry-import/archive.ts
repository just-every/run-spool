import { proposalId } from '../members/import-model';
import { eventId as bugsnagEventId } from '../bugsnag-import/event';
import { validateRollbarTarget, importedAlgorithm } from '../rollbar-import/archive.ts';
import { canonical, hash, identity } from '../privacy';
import { storedLabel } from './issue-label';
import { storedDecision } from './issue-decision';
import { knownKeyLimit, knownKeyPattern } from './known-keys';
export const importedTables:Record<string,string[]>={sentry_project_aliases:['id','project'],sentry_import_targets:['kind','id','revision','source']};
export function legacyImportDefaults(data:any){return {...data,events:data.events.map((event:any)=>({...event,historical:0})),sentry_project_aliases:data.projects.map((project:any,index:number)=>({id:index+1,project:project.id})),sentry_import_targets:[]}}
export async function validateImportedRows(data:any){
  const projects=new Set(data.projects.map((p:any)=>p.id)),aliases=new Set(),projectAliases=new Set(),metadata=new Map<string,any>();
  for(const row of data.sentry_project_aliases){if(!Number.isSafeInteger(row.id)||row.id<1||!projects.has(row.project)||aliases.has(row.id)||projectAliases.has(row.project))throw new Error('Archive Sentry alias');aliases.add(row.id);projectAliases.add(row.project)}
  if(projectAliases.size!==projects.size)throw new Error('Archive project alias coverage');
  for(const row of data.sentry_import_targets){
    if(!['project','release','issue','event','import-proposal'].includes(row.kind)||typeof row.id!=='string'||typeof row.revision!=='string'||!row.revision||row.revision.length>100)throw new Error('Archive import identity');
    const source=JSON.parse(row.source);
    if(source?.vendor==='rollbar'){
      await validateRollbarTarget(row,source,data);
      const key=JSON.stringify([row.kind,row.id]);if(metadata.has(key))throw new Error('Archive duplicate import target');metadata.set(key,source);
      continue;
    }
    const {shortId,count,assignedTo,userCount,preferences,platform,directoryTeam,known,priority,archived,resolution,nativeRevision,...named}=source??{},label=Object.fromEntries(Object.entries({shortId,count,assignedTo,userCount}).filter(([,value])=>value!==undefined));
    if(!source||!['id,organization,project','id,organization,project,vendor'].includes(Object.keys(named).sort().join())||Object.values({...named,...label}).some(value=>typeof value!=='string'||!value||value.length>200))throw new Error('Archive import source');
    // Only a Sentry issue carries Sentry's short ID and total, exactly as the importer keeps them.
    if(Object.keys(label).length&&(row.kind!=='issue'||source.vendor!==undefined||!storedLabel(label)))throw new Error('Archive import source');
    if(nativeRevision!==undefined&&(row.kind!=='issue'||!Number.isSafeInteger(nativeRevision)||nativeRevision<2))throw new Error('Archive import revision');
    if(platform!==undefined&&(row.kind!=='project'||source.vendor!==undefined||typeof platform!=='string'||!/^[a-z0-9.-]{1,60}$/.test(platform)))throw new Error('Archive project platform');
    if(directoryTeam!==undefined&&(row.kind!=='project'||source.vendor!==undefined||
      !directoryTeam||Object.keys(directoryTeam).sort().join()!=='team,workspace'||
      !data.spool_organizations.some((org:any)=>org.id===directoryTeam.workspace)||
      typeof directoryTeam.team!=='string'||!directoryTeam.team||directoryTeam.team.length>100))throw new Error('Archive imported project team');
    if(preferences!==undefined&&(row.kind!=='issue'||source.vendor!==undefined||!preferences||typeof preferences!=='object'||Array.isArray(preferences)
      ||Object.entries(preferences).some(([id,pref])=>!/^[a-f0-9]{64}$/.test(id)||(pref!=='subscribed'&&pref!=='unsubscribed'))))throw new Error('Archive issue preferences');
    if([known,priority,archived,resolution].some(value=>value!==undefined)&&(row.kind!=='issue'||![undefined,'bugsnag'].includes(source.vendor)||!storedDecision(source)
      ||known!==undefined&&(!Array.isArray(known)||!known.length||known.length>knownKeyLimit||known.some(key=>typeof key!=='string'||!knownKeyPattern.test(key)))))throw new Error('Archive issue decision');
    if(canonical(source)!==row.source)throw new Error('Archive import source encoding');
    const key=JSON.stringify([row.kind,row.id]);if(metadata.has(key))throw new Error('Archive duplicate import target');metadata.set(key,source);
    const vendor=source.vendor??'sentry';if(!['sentry','bugsnag'].includes(vendor))throw new Error('Archive import vendor');
    const project=vendor+'-'+(await hash(JSON.stringify([source.organization,source.project]))).slice(0,32);
    let exists=false;
    if(row.kind==='project')exists=row.id===project&&data.projects.some((p:any)=>p.id===project);
    if(row.kind==='release'){const id=JSON.parse(row.id);exists=Array.isArray(id)&&id.length===2&&id[0]===project&&id[1]===source.id&&data.releases.some((r:any)=>r.project===project&&r.name===source.id)}
    if(row.kind==='issue')exists=row.id===await hash(JSON.stringify([vendor,source.organization,source.project,source.id]))&&data.issues.some((i:any)=>i.id===row.id&&i.project===project);
    if(row.kind==='event'){const id=JSON.parse(row.id);exists=Array.isArray(id)&&id.length===2&&id[0]===project&&id[1]===(vendor==='bugsnag'?bugsnagEventId(source.organization,source.project,source.id):source.id.toLowerCase())&&data.events.some((e:any)=>e.project===project&&e.id===id[1]&&e.historical===1)}
    if(row.kind==='import-proposal')exists=data.spool_import_proposals.some((p:any)=>p.id===row.id&&p.project===project&&row.id===proposalId(source.organization,p.kind,source.id));
    if(!exists)throw new Error('Archive imported native reference');
  }
  for(const issue of data.issues.filter((row:any)=>importedAlgorithm(row.algorithm))){
    const source=metadata.get(JSON.stringify(['issue',issue.id]));
    if(source?.vendor==='rollbar')continue;
    if(!source||issue.fingerprint!==await hash(JSON.stringify([(source.vendor??'sentry')+'-import',source.organization,source.project,source.id])))throw new Error('Archive imported issue grouping');
  }
  for(const event of data.events){
    if(![0,1].includes(event.historical))throw new Error('Archive event history marker');
    const imported=importedAlgorithm(data.issues.find((issue:any)=>issue.id===event.issue)?.algorithm);
    if((event.historical===1)!==imported)throw new Error('Archive imported event grouping');
    if(imported&&!metadata.has(JSON.stringify(['event',JSON.stringify([event.project,event.id])]))){throw new Error('Archive imported event provenance')}
  }
}
export function importedDiagnostic(value:any,event:any){
  if(!Array.isArray(value)||value.length!==event.frames.length)throw new Error('Archive imported diagnostic');
  for(const [index,diagnostic] of value.entries())if(!diagnostic||Object.keys(diagnostic).sort().join()!=='generated,source,status'||!['imported_raw_stack','imported_symbolicated_stack'].includes(diagnostic.status)||!['sentry-api-export','bugsnag-api-export','rollbar-api-export'].includes(diagnostic.source)||canonical(diagnostic.generated)!==canonical(event.frames[index]))throw new Error('Archive imported diagnostic');
}
