import type { ClassAndFacts } from '../../modules/agent-door/types';
import type { D1Database } from '../../modules/import-kit/src/d1/types';
import { DoorError } from '../../modules/import-kit/src/door/protocol';
import type { DoorSnapshot } from '../../modules/import-kit/src/door/types';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity';
import { mappingVersion } from './source';
import { mappingVersion as bugsnagVersion } from '../bugsnag-import/source';
import { mappingVersion as rollbarVersion } from '../rollbar-import/identity';
import { destinationEffects, type PolicyMember, type PolicyProject, type Team } from './plan-policy-destination';

/** Whose records an approval names. A mapping that is not listed cannot be classified. */
const trackers = new Map([[mappingVersion,'Sentry'],[bugsnagVersion,'Bugsnag'],[rollbarVersion,'Rollbar']]);
export const trackerOf = (mapping: string) => trackers.get(mapping) ?? unsupported();
const unsupported = (): never => { throw new DoorError('unsupported_import_effect',409); };
// A source row or its retained original can carry text and fields beyond the
// native projection, including personal data scrubbed from that projection.
// Classification never needs to inspect or emit the contents of an original.
export async function classifyPlanEffects(db:D1Database, snapshot:Readonly<DoorSnapshot>) {
 const {plan}=snapshot;
 const tracker=trackers.get(plan.mappingVersion);
 if (plan.destination!=='spool-owner' || !tracker) return unsupported();
 const projects=new Map<string,PolicyProject>(), members:PolicyMember[]=[];
 const project=(id:string)=>{
  if (typeof id!=='string' || !id) unsupported();
  let p=projects.get(id);
  if (!p) { p={id,write:false,create:false,team:null}; projects.set(id,p); }
  return p;
 };
 let standard=0;
 const original=plan.source.artifacts.some(artifact=>artifact.original?.status==='available');
 const privateRecords=original ? Math.max(1,plan.source.records.length) : plan.source.records.length;
 for (const entry of plan.entries) {
  for (const effect of entry.effects) {
   const {native,source}=effect.value as any;
   if (!native || !source || effect.attachment) unsupported();
   switch (effect.targetKind) {
    case 'project': {
     const p=project(native.id);
     if (p.write || native.id!==effect.targetId) unsupported();
     standard++;
     p.write=true;
     p.create=effect.expectedRevision===undefined;
     if (source.directoryTeam!==undefined) {
      const t=source.directoryTeam;
      if (!t || typeof t.workspace!=='string' || !t.workspace || typeof t.team!=='string' || !t.team) unsupported();
      p.team=[t.workspace,t.team] satisfies Team;
     }
     break;
    }
    case 'release': case 'issue': case 'event':
     standard++;
     if (effect.targetKind==='event' && native.historical!==1) unsupported();
     project(native.project);
     break;
    case 'import-proposal': {
     project(native.project);
     if (native.state!=='pending' || native.id!==effect.targetId) unsupported();
     let payload;
     try { payload=JSON.parse(native.payload); } catch { unsupported(); }
     if (!payload || typeof payload!=='object') unsupported();
     if (native.kind==='alert' || native.kind==='ownership') {
      if (payload.enabled!==false) unsupported();
      standard++;
     } else if (native.kind==='member') {
      if (payload.directory===undefined) break; // Separate native review.
      if (!['held','existing','active'].includes(payload.directory?.state)) unsupported();
      if (payload.directory.state==='active') {
       if (!['member','billing'].includes(payload.role) || typeof payload.directory.workspace!=='string' ||
        typeof payload.email!=='string' || !Array.isArray(payload.grants)) unsupported();
       for (const grant of payload.grants) {
        if (!['member','maintainer'].includes(grant?.role)) unsupported();
        project(grant.project);
       }
      }
      members.push({id:native.id,payload});
     } else if (native.kind==='team') standard++;
     else unsupported();
     break;
    }
    default: unsupported();
   }
  }
 }
 const result=await destinationEffects(db,plan.principalId,snapshot.id,[...projects.values()],members);
 const classes: ClassAndFacts[]=[];
 if (standard || !privateRecords && !result.people) classes.push({class:'standard',facts:{measure:standard}});
 if (privateRecords) classes.push({class:'sensitive',facts:{measure:privateRecords,kind:tracker+' import records',counterparty:'internal'}});
 if (result.people) classes.push({class:'access',facts:{measure:result.people,...result.direction?{direction:result.direction}:{}}});
 return {classes,guard:result.guard,binding:sha256(canonicalJson([plan.fingerprint,classes,result.witness]))};
}
