import branding from '../../branding.json' with { type: 'json' };
import { memberIdentity, proposalId, timestamp } from '../members/import-model';
import { sha256, canonicalJson } from '../../modules/import-kit/src/provenance/identity.ts';
import type { ImportMapping, MappingResult, SourceBundle, SourceRecord } from '../../modules/import-kit/src/types.ts';
import { identity, normalize, scrub } from '../privacy.ts';
import { absentDist, sentryDistBuild } from '../releases/build.ts';
import { ProjectReleaseOrder, nothingHeld, type Held } from './release-order';
import { apiEvent } from './event.ts';
import { mapAlert, sentryRuleKinds } from './alert-rules';
import { issueTitle, mappingVersion, sourceText } from './source.ts';
import { sentryIssueLabel } from './issue-label';
import { issueDecision } from './issue-decision';
import { exportedKeys, knownKeyLimit } from './known-keys';
import { sourceRoster, type RosterDestination } from './roster-plan';
import { nativeIssue,nativeProject } from './native-identity';
export { nativeProject } from './native-identity';
const time=(value:any)=>{const n=Date.parse(value);if(!Number.isSafeInteger(n)||n<0)throw new Error('Source timestamp required');return n};
const effects=(targetKind:string,targetId:string,native:any,source:any):MappingResult=>({effects:[{targetKind,targetId,value:{native,source}}]});
// An organization without team roles reports teamRole null: Sentry then gives
// each team member the team role its organization role implies. Every one of
// these stays within the project role the same organization role receives.
const inheritedTeamRole=new Map<unknown,string>([['member','contributor'],['admin','admin'],['manager','admin'],['owner','admin']]);
const omitted=(data:any,allowed:string[])=>Object.keys(data).filter(key=>!allowed.includes(key)).map(field=>({field,reason:`Not represented in ${branding.name}; exact source remains in the private import journal.`}));
/** Pure mapping: no credentials, lifecycle execution, alerts or SDK admission. */
export function organizationMapping(bundle:SourceBundle,operationKey:string,vendor:'sentry'|'bugsnag'='sentry',decodeEvent:typeof apiEvent=apiEvent,held:Held=nothingHeld, directory?:RosterDestination,keysOf:typeof exportedKeys=exportedKeys):ImportMapping {
  const roster=sourceRoster(bundle,directory);
  const projectId=(org:string,slug:string)=>nativeProject(org,slug,vendor);
  const issueId=(org:string,slug:string,id:string)=>nativeIssue(org,slug,id,vendor);
  const provenance=(source:any)=>vendor==='sentry'?source:{...source,vendor};
  sourceText(operationKey,'import operation key');
  const occurrence=(id:string)=>{const hex=sha256(JSON.stringify([operationKey,id]));return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20,32)}`};
  const projects=new Map<string,any>(),releases=new Map<string,any>(),issues=new Map<string,any>(),decodedEvents=new Map<string,ReturnType<typeof apiEvent>>();
  const organization = (bundle.records.find(record => record.kind === 'projects')?.payload as any)?.organization;
  const projectErrors=new Map<string,string>(),issueErrors=new Map<string,string>(),releaseErrors=new Map<string,string>();
  const eventErrors=new Map<string,string>(),counts=new Map<string,number>(),distSets=new Map<string,Set<string>>();
  for(const record of bundle.records){const p=record.payload as any;if(record.kind==='projects'){const slug=sourceText(p.data.slug,'project slug');if(projects.has(slug)&&canonicalJson(projects.get(slug))!==canonicalJson(p.data))throw new Error('Conflicting project slug');projects.set(slug,p.data)}if(record.kind==='issues')issues.set(JSON.stringify([p.project,p.data.id]),p.data)}
  for(const [slug,data] of projects){try{
   if(held.occupiedProjects.has(projectId(organization,slug)))throw new Error('Project is already present under another import source');
   sourceText(data.name,'project name');time(data.dateCreated);
  }catch(error){projectErrors.set(slug,(error as Error).message)}}
  for(const [key,data] of issues){try{const [slug]=JSON.parse(key);if(!projects.has(slug)||projectErrors.has(slug))throw new Error('Issue project is missing or rejected');sourceText(data.id,'issue id');issueTitle(data.title);if(!['unresolved','resolved','ignored'].includes(data.status))throw new Error('Unsupported source issue state');if(time(data.firstSeen)>time(data.lastSeen))throw new Error('Issue timestamps are reversed')}catch(error){issueErrors.set(key,(error as Error).message)}}
  // A part of a larger export declares every release's distributions across the
  // whole export; a whole bundle reads them from its own events.
  const declared:any[]|undefined=(bundle.records.find(r=>r.kind==='manifest')?.payload as any)?.part?.builds;
  // An invalid distribution's event is refused when it decodes, so it adds no build.
  for(const [slug,version,dists] of declared??[])distSets.set(JSON.stringify([slug,version]),new Set(dists.flatMap((dist:unknown)=>{try{return [sentryDistBuild(dist)]}catch{return []}})));
  for(const record of bundle.records.filter(r=>r.kind==='events')){
    const p=record.payload as any;
    try {
      if(!projects.has(p.project)||projectErrors.has(p.project))throw new Error('Event project is missing or rejected');
      const issueId=sourceText(p.data.groupID,'event groupID');
      if(!issues.has(JSON.stringify([p.project,issueId]))||issueErrors.has(JSON.stringify([p.project,issueId])))throw new Error('Event issue is missing or rejected');
      const decoded=decodeEvent(p.data);decodedEvents.set(record.sourceId,decoded);
      const key=JSON.stringify([p.project,decoded.event.release]);
      if(!declared){if(!distSets.has(key))distSets.set(key,new Set());distSets.get(key)!.add(decoded.event.build)}
    }catch(error){eventErrors.set(record.sourceId,(error as Error).message)}
  }
  const orderByProject = new Map<string, ProjectReleaseOrder>();
  const namesByProject = new Map<string, Map<string, number>>();
  for (const slug of projects.keys()) {
    orderByProject.set(slug, new ProjectReleaseOrder(held, projectId(organization, slug)));
    namesByProject.set(slug, new Map());
  }
  // Native release identity has one build. Ambiguous exported distributions are rejected explicitly.
  for(const record of bundle.records.filter(r=>r.kind==='releases')){
    const p=record.payload as any;
    try{
      identity(p.data.version,'release');time(p.data.dateCreated);
      if(!Array.isArray(p.data.projects)||!p.data.projects.length)throw new Error('Release project membership required');
      for (const project of p.data.projects) {
        const slug = sourceText(project?.slug, 'release project');
        const order = orderByProject.get(slug);
        if (!order || projectErrors.has(slug)) throw new Error('Release project is missing or rejected');
        const existing = order.byName.get(p.data.version);
        if (existing && !existing.imported) throw new Error('Release name already belongs to a native release');
        if ((distSets.get(JSON.stringify([slug,p.data.version]))?.size ?? 0) > 1) throw new Error('Multiple distributions for one release are outside the native release contract');
      }
      for (const {slug} of p.data.projects) {
        releases.set(JSON.stringify([slug,p.data.version]), p.data);
        namesByProject.get(slug)!.set(p.data.version, time(p.data.dateCreated));
      }
    }catch(error){releaseErrors.set(record.sourceId,(error as Error).message)}
  }
  for (const [slug, names] of namesByProject) orderByProject.get(slug)!.allocate([...names]);
  // Each occurrence resolves in its own project. A release absent from this
  // capture can still be referenced if this import already owns it.
  const observed = new Map<string, number>();
  const acceptedEvents=new Map<string,ReturnType<typeof apiEvent>>();
  const seenEvents=new Set<string>();
  // What recognises each issue's error when it next happens live (see known-keys.ts).
  const knownKeys=new Map<string,Set<string>>();
  const liveEvents=new Map(held.live.map(row=>[JSON.stringify([row.project,row.id]),row.issue]));
  const receivedLive=new Set<string>();
  // An event removed here since an earlier part brought it stays away, so its issue does not count it. Only
  // the count written differs: the record itself still compares as unchanged.
  const removed=new Set(held.gone.map(row=>JSON.stringify([row.project,row.id]))),removedCounts=new Map<string,number>();
  for(const record of bundle.records.filter(r=>r.kind==='events')){
    const p=record.payload as any,decoded=decodedEvents.get(record.sourceId);if(!decoded)continue;
    const group = JSON.stringify([p.project, p.data.groupID]);
    {
      const native=projectId(organization,p.project),live=liveEvents.get(JSON.stringify([native,decoded.event.eventId]));
      const known=knownKeys.get(group)??new Set<string>();knownKeys.set(group,known);
      for(const value of [...live?['i:'+live]:[],...keysOf(native,p.data)])known.add(value);
      // Both trackers received this occurrence. The live one stays; it is never counted twice.
      if(live){receivedLive.add(record.sourceId);continue}
    }
    const name = decoded.event.release;
    const key = JSON.stringify([p.project, name]);
    const order = orderByProject.get(p.project)!;
    const existing = order.byName.get(name);
    const captured = releases.has(key);
    if (name && !captured && !existing?.imported) {
      const event=decoded.event;
      decoded.event=normalize({...event,release:'',sentry:{...event.sentry!,release:undefined,truncation:[...event.sentry!.truncation,{path:'release',reason:'release_not_imported'}]}});
      decoded.releaseDropped=true;
    }
    if (decoded.event.release && (captured ? !distSets.get(key)?.has(decoded.event.build) : existing?.build !== decoded.event.build)) {
      eventErrors.set(record.sourceId,'Event distribution differs from its release');
      continue;
    }
    observed.set(group, Math.max(observed.get(group) ?? 0, order.sequences.get(decoded.event.release) ?? 0));
    acceptedEvents.set(record.sourceId,decoded);
    if(!seenEvents.has(record.sourceId)){
      seenEvents.add(record.sourceId);counts.set(group,(counts.get(group)??0)+1);
      if(removed.has(JSON.stringify([projectId(organization,p.project),decoded.event.eventId])))removedCounts.set(group,(removedCounts.get(group)??0)+1);
    }
  }
  // The door compares source hashes before remapping. Include the grouped
  // event count and the resolved references so an unchanged API row is
  // reconsidered when another record supplies its event or named release.
  {
    // An issue keeps the events earlier imports gave it that this capture no
    // longer lists: its count and watermark cover them, as native archives require.
    const stored=new Map(held.stored.map(row=>[row.id,{preferences:JSON.parse(row.preferences??'{}'),known:JSON.parse(row.known??'[]')}]));
    const capturedEvents = new Set<string>();
    for (const record of bundle.records) if (acceptedEvents.has(record.sourceId)) {
      capturedEvents.add(JSON.stringify([projectId(organization, (record.payload as any).project), acceptedEvents.get(record.sourceId)!.event.eventId]));
    }
    const keptEvents = new Map(held.eventStats.map(row=>[row.issue,{count:row.count,seq:row.seq}]));
    for (const event of held.events) {
      if (capturedEvents.has(JSON.stringify([event.project, event.id]))) continue;
      const kept=keptEvents.get(event.issue)??{count:0,seq:0};
      keptEvents.set(event.issue,{count:kept.count+1,seq:Math.max(kept.seq,event.seq)});
    }
    for (const record of bundle.records) {
      const payload = record.payload as any;
      const sequences = orderByProject.get(payload.project)?.sequences;
      if (record.kind === 'issues') {
        const key = JSON.stringify([payload.project, payload.data.id]);
        const named = payload.data.lastRelease ?? payload.data.release ?? payload.data.firstRelease;
        const kept = keptEvents.get(issueId(organization, payload.project, payload.data.id)) ?? {count:0,seq:0};
        payload.releaseSeq = Math.max(observed.get(key) ?? 0, sequences?.get(named?.version ?? named) ?? 0, kept.seq);
        payload.eventCount = (counts.get(key) ?? 0) + kept.count;
        const earlier=stored.get(issueId(organization,payload.project,payload.data.id));
        const known=[...new Set([...payload.issueKeys??[],...knownKeys.get(key)??[],...earlier?.known??[]])].slice(0,knownKeyLimit);
        if(known.length)payload.known=known;
        const preferences={...earlier?.preferences};
        if(payload.viewerMemberId&&typeof payload.data.isSubscribed==='boolean'){
          const viewer=proposalId(organization,'member',payload.viewerMemberId);
          if(payload.data.subscriptionDetails?.disabled===true)preferences[viewer]='unsubscribed';
          else if(payload.data.isSubscribed)preferences[viewer]='subscribed';
          else delete preferences[viewer];
        }
        if(Object.keys(preferences).length)payload.preferences=preferences;
      } else if (record.kind === 'events') {
        const event = acceptedEvents.get(record.sourceId);
        payload.releaseSeq = event ? sequences?.get(event.event.release) ?? 0 : null;
      }
    }
  }
  const detectorRecords = bundle.records.filter(record => record.kind === 'detectors');
  const detectorById = new Map(detectorRecords.map(record => [String((record.payload as any).data.id), record]));
  const linkedDetectors = new Set(bundle.records.filter(record => record.kind === 'workflows').flatMap(record => {
    const ids = (record.payload as any).data.detectorIds;
    return Array.isArray(ids) ? ids.map(String) : [];
  }));
  const allowedProjects = [...projects.keys()].filter(slug => !projectErrors.has(slug)).sort();
  function alertProjects(data: any, scoped: string | null): (string|undefined)[] {
    const ids: any[] = scoped ? [scoped] : Array.isArray(data.projects) ? data.projects : [data.projectId ?? data.project];
    return [...new Set(ids.map(value => {
      const ref = value?.slug ?? value?.id ?? value;
      return allowedProjects.find(slug => slug === ref || String(projects.get(slug).id) === String(ref));
    }))];
  }
  function mapAlertRecord(record: SourceRecord): MappingResult {
    const { organization, project, data } = record.payload as any;
    const location = record.location?.pointer ?? '';
    if (!allowedProjects.length) throw new Error('Alert proposal requires an accepted project');
    if (record.kind === 'detectors' && linkedDetectors.has(String(data.id))) {
      return { effects: [], unmapped: [{ reason: 'Monitor definition is linked from its workflow proposal.' }] };
    }
    const detectors = record.kind === 'workflows' && Array.isArray(data.detectorIds) && data.detectorIds.length
      ? [...new Set(data.detectorIds.map(String))].map(ref => detectorById.get(ref as string))
      : [undefined];
    const result: MappingResult = { effects: [], unmapped: [] };
    for (const detector of detectors) {
      const linked = detector ? { data: (detector.payload as any).data, location: detector.location?.pointer ?? (detector as any).pointer ?? '' } : undefined;
      const proposal = mapAlert(record.kind, data, location, linked);
      const slugs = alertProjects(linked?.data ?? data, project);
      for (const slug of slugs.length ? slugs : [undefined]) {
        const custody = slug ?? allowedProjects[0], native = projectId(organization,custody);
        const sourceId = record.kind + ':' + sha256(canonicalJson([String(data.id), slug ?? null, linked?.data.id ?? null]));
        const id = proposalId(organization, 'alert', sourceId);
        const unavailable = slug ? [] : [{ path: location, reason: 'Source project has no matching imported project' }];
        const payload = canonicalJson({ ...proposal, omissions: [...proposal.omissions, ...unavailable] });
        const created = Date.parse(data.dateCreated ?? data.created ?? '');
        result.effects.push(...effects('import-proposal',id,{id,project:native,kind:'alert',payload,state:'pending',version:1,created:Number.isSafeInteger(created)&&created>=0?created:0},
          {organization, project:custody, id:sourceId}).effects);
        result.unmapped!.push(...[...proposal.omissions, ...unavailable].map(({path,reason}) => ({field:path,reason})));
      }
    }
    return result;
  }
  return {version:vendor==='sentry'?mappingVersion:'spool-bugsnag-org-v1',map(record:SourceRecord):MappingResult{
    const result=mapRecord(record);
    for(const effect of result.effects){const value=effect.value as any;value.source=provenance(value.source)}
    return result;
  }};
  function mapRecord(record:SourceRecord):MappingResult{
    const p=record.payload as any,data=p.data;
    if(record.kind==='manifest')return {effects:[],unmapped:[{reason:'Export window, declared omissions and organization metadata are retained for review; no account or credentials are created.'}]};
    try {
      const org=p.organization;
      const parentError=record.kind==='projects'?projectErrors.get(data.slug):record.kind==='releases'?releaseErrors.get(record.sourceId):record.kind==='issues'?issueErrors.get(JSON.stringify([p.project,data.id])):undefined;
      if(parentError)throw new Error(parentError);
      if(record.kind==='projects'){
        const slug=sourceText(data.slug,'project slug'),id=projectId(org,slug);
        const platform=vendor==='sentry'&&typeof data.platform==='string'&&/^[a-z0-9.-]{1,60}$/.test(data.platform)?{platform:data.platform}:{};
        const directoryTeam=roster.projectTeam(data);
        const result=effects('project',id,{id,name:scrub(sourceText(data.name,'project name')),created:time(data.dateCreated)},{organization:org,project:slug,id:data.id,...platform,...directoryTeam?{directoryTeam}:{}});
        result.unmapped=omitted(data,['id','slug','name','dateCreated',...Object.keys(platform)]);return result;
      }
      if(record.kind==='releases'){
        if(!Array.isArray(data.projects)||!data.projects.length)throw new Error('Release project membership required');
        const name=identity(data.version,'release');const result:MappingResult={effects:[],unmapped:omitted(data,['version','dateCreated','projects'])};
        const seen=new Set<string>();
        for(const linked of data.projects){const slug=sourceText(linked.slug,'release project');if(seen.has(slug))continue;seen.add(slug);if(!projects.has(slug))throw new Error('Release project missing');const key=JSON.stringify([slug,name]);if((distSets.get(key)?.size??0)>1)throw new Error('Multiple distributions for one release are outside the native release contract');const order=orderByProject.get(slug)!,existing=order.byName.get(name);
          const build=[...distSets.get(key)??[]][0]??existing?.build??absentDist;const project=projectId(org,slug);
          result.effects.push(...effects('release',JSON.stringify([project,name]),{project,name,seq:order.sequences.get(name)!,build,created:time(data.dateCreated)},{organization:org,project:slug,id:name}).effects)}
        return result;
      }
      if(vendor==='sentry'&&sentryRuleKinds.includes(record.kind))return mapAlertRecord(record);
      if(vendor==='sentry'&&['members','teams','team-members','ownership'].includes(record.kind)){
        const available=[...projects.keys()].filter(slug=>!projectErrors.has(slug));
        if(!available.length)throw new Error('Roster requires an accepted project for erasure custody');
        const teamProjects=(team:any)=>available.filter(slug=>roster.covers(team,projects.get(slug)));
        if(record.kind==='team-members')return {effects:[],unmapped:[{reason:"Team membership supplies the source roster’s project scopes."}]};
        let kind:string,payload:any,slug:string,created:number;
        if(record.kind==='members'){
          kind='member';const member=memberIdentity(data,!!directory),scopes=new Map<string,string>(),teamIds:string[]=[];
          for(const team of roster.teams){
            const linked=roster.links.filter(r=>r.team===team.slug&&r.data.id===data.id);
            if(!linked.length)continue;
            teamIds.push(sourceText(team.id,'team id'));
            for(const r of linked){const role=r.data.teamRole===null?inheritedTeamRole.get(data.orgRole):r.data.teamRole;if(!['member','contributor','admin'].includes(role))throw new Error('Unsupported source team role; no scope is broadened');
              if(member.projectRole)for(const project of teamProjects(team))scopes.set(project,scopes.get(project)==='maintainer'||member.projectRole==='maintainer'||role==='admin'?'maintainer':'member');}
          }
          if(directory&&data.orgRole==='owner')for(const project of available)scopes.set(project,'maintainer');
          slug=[...scopes.keys()].sort()[0]??available[0];created=member.sourceCreated;
          payload={...member,...p.organizationName?{organizationName:p.organizationName}:{},sourceId:data.id,sourceRole:data.orgRole,teamIds,grants:[...scopes].sort().map(([slug,role])=>({project:projectId(org,slug),role})),
            dropped:['Source sign-in, SSO, password and 2FA trust','Flags other than membership restrictions','inviteStatus','inviterName'],
            sourceUserId:typeof data.user?.id==='string'?data.user.id:null};
        }else if(record.kind==='teams'){
          kind='team';sourceText(data.id,'team id');sourceText(data.slug,'team slug');sourceText(data.name,'team name');created=timestamp(data.dateCreated);
          const linked=teamProjects(data);slug=linked[0]??available[0];
          payload={sourceId:data.id,slug:data.slug,name:data.name,projects:linked.map(slug=>projectId(org,slug)),
            memberIds:bundle.records.filter(r=>r.kind==='team-members'&&(r.payload as any).team===data.slug).map(r=>(r.payload as any).data.id),dropped:['access','hasAccess','isMember','teamRole','flags','avatar']};
        }else{
          kind='ownership';slug=sourceText(p.project,'ownership project');if(!projects.has(slug)||projectErrors.has(slug))throw new Error('Ownership project missing or rejected');
          created=timestamp(data.dateCreated);timestamp(data.lastUpdated);
          if(typeof data.raw!=='string'||!data.schema||!Array.isArray(data.schema.rules))throw new Error('Ownership raw and schema required');
          payload={...data,enabled:false,sourceId:slug,sourceRevision:data.lastUpdated,
            dropped:['isActive (disabled)','autoAssignment (not activated)','codeownersAutoSync (no provider consent or fetch)']};
        }
        const sourceId=sourceText(kind==='ownership'?slug:data.id,'source id'),id=proposalId(org,kind,sourceId);
        if(kind==='member'){
          const admission=roster.admission(id,payload,payload.grants.length);
          if(admission)payload.directory=admission;
        }
        const result=effects('import-proposal',id,{id,project:projectId(org,slug),kind,payload:canonicalJson(payload),state:'pending',version:1,created},{organization:org,project:slug,id:sourceId});
        result.unmapped=omitted(data,record.kind==='members'?['id','email','name','orgRole','pending','expired','dateCreated','user']:record.kind==='teams'?['id','slug','name','dateCreated','projects']:['raw','schema','dateCreated','lastUpdated']);
        if(record.kind==='members')result.unmapped.push({field:'user',reason:'Account flags qualify roster admission and the viewer address can bind that user’s preferences. Source sign-in, SSO, 2FA, sessions and credentials confer no trust.'});
        if(record.kind==='ownership')result.unmapped.push({field:'schema',reason:'Exact rules are disabled proposals. Unsupported matchers and unresolved owners require native review; source-order preview is not a repository revision.'});
        return result;
      }
      if(!['issues','events'].includes(record.kind))return {effects:[],unmapped:[{reason:'Unsupported collection retained in the private source journal, without native effects.'}]};
      if(!projects.has(p.project))throw new Error('Source project missing');
      const project=projectId(org,p.project);
      if(record.kind==='issues'){
        const sourceId=sourceText(data.id,'issue id'),id=issueId(org,p.project,sourceId),fingerprint=sha256(JSON.stringify([vendor+'-import',org,p.project,sourceId]));
        const states:Record<string,string>={unresolved:'open',resolved:'resolved',ignored:'suppressed'};const state=states[data.status];if(!state)throw new Error('Unsupported source issue state');
        const sequences=orderByProject.get(p.project)!.sequences;
        // An error whose events were not exported names no release: the newest imported one stands in.
        const ceiling=vendor==='sentry'||p.releaseSeq?p.releaseSeq:Math.max(0,...sequences.values());
        const title=issueTitle(scrub(data.title));
        const label=vendor==='sentry'?sentryIssueLabel(data):{};
        const viewer=p.preferences?{preferences:p.preferences}:{};
        const decision=issueDecision(data);
        const result=effects('issue',id,{id,project,fingerprint,algorithm:'sentry-import-v1',title:title.title,state,revision:1,count:(p.eventCount??counts.get(JSON.stringify([p.project,sourceId]))??0)-(removedCounts.get(JSON.stringify([p.project,sourceId]))??0),first_seen:time(data.firstSeen),last_seen:time(data.lastSeen),resolved_seq:state==='resolved'?ceiling:null,latest_release_seq:ceiling},{organization:org,project:p.project,id:sourceId,...label,...viewer,...decision,...p.known?{known:p.known}:{}});
        result.unmapped=omitted(data,['id','title','status','firstSeen','lastSeen',...vendor==='sentry'?['lastRelease','release','firstRelease']:[],...Object.keys(label),...decision.priority?['priority']:[],...decision.archived||decision.resolution?['statusDetails','substatus']:[],...p.viewerMemberId&&typeof data.isSubscribed==='boolean'?['isSubscribed']:[]]);
        if(label.assignedTo)result.unmapped.push({field:'assignedTo',reason:'The source assignee label is shown. The source ID and email confer no native assignment or routing.'});
        if(title.full!==undefined)result.unmapped.push({field:'title',reason:`Title shortened to ${branding.name}'s 200 characters; the full title stays in this import's source record.`});
        return result;
      }
      if(record.kind==='events'){
        if(receivedLive.has(record.sourceId))return {effects:[],unmapped:[{reason:`${branding.name} already received this occurrence live; it is kept once.`}]};
        const decoded=acceptedEvents.get(record.sourceId);if(!decoded)throw new Error(eventErrors.get(record.sourceId)??'Event unavailable');
        const {event,received,raw,releaseDropped}=decoded,issue=issueId(org,p.project,data.groupID),payload=JSON.stringify(event);
        const diagnostic=JSON.stringify(event.frames.map(generated=>({generated,status:raw?'imported_raw_stack':'imported_symbolicated_stack',source:vendor+'-api-export'})));
        const result=effects('event',JSON.stringify([project,event.eventId]),{id:event.eventId,project,issue,release:event.release,release_seq:event.release?orderByProject.get(p.project)!.sequences.get(event.release)!:0,build:event.build,environment:event.environment,payload,digest:sha256(canonicalJson(event)),diagnostic,received,occurrence:occurrence(record.sourceId),historical:1},{organization:org,project:p.project,id:data.eventID});
        result.unmapped=[...omitted(data,['eventID','groupID','release','dist','environment',...typeof data.level==='string'?['level']:[],'tags','dateCreated','dateReceived','entries']),...(data.tags!==undefined?[{field:'tags',reason:'String tag pairs pass through native evidence scrubbing. User identity tags, invalid pairs and additional tag properties stay in the private source.'}]:[]),{field:'entries',reason:'Only exception locations and breadcrumb labels are scrubbed into evidence. User, request, contexts, extra data and original source text stay out of native events.'},...(!raw&&event.frames.length?[{field:'rawStacktrace',reason:'Sentry\'s symbolicated locations are kept, as Sentry shows them; its raw generated positions stay in this import\'s source record, and a fresh source-map verification is unavailable.'}]:[]),...(!event.frames.length?[{field:'stacktrace',reason:'Sentry holds no located stack for this event; it is kept as its message.'}]:[]),...(releaseDropped?[{field:'release',reason:'The release this event names is not imported from this export (absent or refused); the event is kept without a release.'}]:[])];return result;
      }
      return {effects:[],unmapped:[{reason:'Unsupported collection retained in the private source journal, without native effects.'}]};
    }catch(error){return {effects:[],rejection:(error as Error).message}}
  }
}
