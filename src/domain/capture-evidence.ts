import { diagnose } from './artifacts';
import { captureGrouping } from './bundle-grouping';
import { prepareRelease } from './releases/admission';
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
/** Whether this capture would be the first occurrence of its issue. */
export async function unseenError(db:D1Database,project:string,input:Envelope,clean=scrub) {
 const {issue}=await captureIdentity(db,project,input,clean);
 return !await db.prepare('SELECT 1 FROM issues WHERE id=? AND count>0').bind(issue).first();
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
