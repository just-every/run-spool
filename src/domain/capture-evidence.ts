import { diagnose } from './artifacts';
import { captureGrouping } from './bundle-grouping';
import { prepareRelease } from './releases/admission';
import { regressionSql } from './releases/order';
import { readGroupingPolicy } from './grouping/policy';
import { hash, normalize, scrub, type Envelope } from './privacy';

async function captureIdentity(db: D1Database, project: string, input: Envelope, clean = scrub) {
 const policy=await readGroupingPolicy(db,project);
 const grouping=policy.revision?policy:undefined;
 const event=normalize(input.sentry?{...input,grouping:undefined,sentry:{...input.sentry,grouping}}:{...input,grouping},clean);
 const fingerprint=await captureGrouping(db,project,event);
 const issue=await hash(project+':'+fingerprint.fingerprint);
 return {...fingerprint,event,issue,groupingRevision:policy.revision};
}
async function captureEvidence(db: D1Database, project: string, input: Envelope, clean = scrub) {
 const identity=await captureIdentity(db,project,input,clean);
 return {...identity,diagnosis:JSON.stringify(await diagnose(db,project,identity.event))};
}
/** Whether this capture may use the places a flood leaves: the first occurrence of its
 * issue, or one that reopens a resolved issue. The next one finds the issue open. */
export async function reservedCapture(db:D1Database,project:string,input:Envelope,sentryIntake:boolean,clean=scrub) {
 const {issue}=await captureIdentity(db,project,input,clean);
 const held=await db.prepare('SELECT count,state FROM issues WHERE id=?').bind(issue).first<{count:number;state:string}>();
 if(!held?.count)return true;
 if(held.state!=='resolved')return false;
 const release=await prepareRelease(db,project,input,sentryIntake,false);
 if(release.refusal)return false;
 // The event is not stored yet, and it may name a release that admission has still to create.
 return !!await db.prepare(`WITH incoming AS (SELECT ?2 project,?3 "release",(SELECT seq FROM releases WHERE project=?2 AND name=?3) release_seq,?4 payload)
  SELECT 1 FROM issues i,incoming WHERE i.id=?1 AND (incoming.release<>'' AND incoming.release_seq IS NULL OR ${regressionSql()})`)
  .bind(issue,project,release.event!.release,sentryIntake&&input.sentry?'{"sentry":{}}':'{}').first();
}
type CaptureReady = {
 evidence:Awaited<ReturnType<typeof captureEvidence>>;
 policyRevision:number;
 notes:string[];
 registeredRelease:string;
};
type CaptureRefusal = {refusal:string};
export type CapturePlan = CaptureRefusal | CaptureReady;

export async function prepareCapture(db:D1Database,project:string,input:Envelope,sentryIntake:boolean,clean=scrub,time?:number):Promise<CaptureRefusal | CaptureReady & {jobs:D1PreparedStatement[]}> {
 const release=await prepareRelease(db,project,input,sentryIntake,true,time);
 if(release.refusal)return {refusal:release.refusal};
 const capacity=await db.prepare("SELECT COALESCE((SELECT n FROM spool_capacity_counts WHERE project=? AND kind='events'),0) total").bind(project).first<{total:number}>();
 if(capacity!.total>=10000)return {refusal:'retained_event_budget'};
 return {
  evidence:await captureEvidence(db,project,release.event!,clean),
  policyRevision:release.policyRevision!,notes:release.notes!,jobs:release.jobs!,registeredRelease:release.event!.release,
 };
}
