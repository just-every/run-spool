import { exposureEvidence, type Deployment } from './evidence';

// "reached" describes the statistical exposure criterion for retained reports.
// A later return to an older release changes the latest sessions, without
// undoing the exposure or telling us what is running on a client now.
const CHANCE_LIMIT = 0.05;
export const EXPOSURE_LIMITS = 'Current use is unknown. Reports can arrive out of order. Check continued use and coverage of affected clients before deciding whether to close the incident.';
const RECEIPT_LIMITS = 'A late report can change the baseline. Receipt times cannot date a client’s attempt or link it to an error. Missing IDs, unreported flows, lost errors and regrouping can leave gaps.';

function latestSessions(clients: number, reporting: number, fixedOrLater: number, tied: number) {
 return { fixedOrLater, older: reporting - fixedOrLater - tied, tied, noReport: clients - reporting };
}
type Reason = { code: string; reason: string };
// The lowest pre-fix failure rate the baseline supports: the lower end of the
// exact (Clopper-Pearson) 95% interval for `failed` of `exposed`. A small
// baseline gives a low bound, so a few quiet users cannot prove a fix.
export function rateLowerBound(failed: number, exposed: number) {
 if (!failed) return 0;
 const logFactorial = [0];
 for (let n = 1; n <= exposed; n++) logFactorial[n] = logFactorial[n - 1] + Math.log(n);
 const atLeast = (p: number) => {
  let sum = 0;
  for (let i = failed; i <= exposed; i++) {
   const term = Math.exp(logFactorial[exposed] - logFactorial[i] - logFactorial[exposed - i] + i * Math.log(p) + (exposed - i) * Math.log1p(-p));
   sum += term;
   // Past the mode the terms only shrink; stop once they no longer count.
   if (i > exposed * p && term < sum * 1e-12) break;
  }
  return sum;
 };
 let low = 0, high = failed / exposed;
 for (let step = 0; step < 50; step++) { const middle = (low + high) / 2; if (atLeast(middle) < 0.025) low = middle; else high = middle; }
 return low;
}

export async function exposureProof(db: D1Database, project: string, issue: string, flow: string, deployed: Deployment, proposed: number, now: number) {
 const row = await exposureEvidence(db, project, issue, flow, deployed, proposed, now);
 if (!row) throw new Error('Exposure evidence unavailable');
 const { affected, baseline, failed, exposed, capturing, reached, unattributed } = row;
 const rate = failed ? failed / baseline : null;
 const bound = rate === null ? null : rateLowerBound(failed, baseline);
 const chance = bound === null ? null : Math.pow(1 - bound, capturing);
 const loss: { reason: string; count: number }[] = JSON.parse(row.loss);
 const denominators = {
  cohort: {
   affectedUsers: affected, unattributedEvents: unattributed, fixedOrLaterEventsBeforeDeploy: row.early,
   everReportedFixedSession: row.affected_tried, exposedOnFixedRelease: row.affected_exposed, reachedOnFixedRelease: reached,
  },
  rollout: { basis: 'ever_reported_since_deploy', usersSinceDeploy: row.total, onFixedRelease: row.tried, share: row.total ? row.tried / row.total : null },
  latestSessions: {
   lastReceived: row.last_session, lastAffectedReceived: row.last_affected_session,
   all: latestSessions(row.total, row.total, row.latest_fixed, row.tied),
   affected: latestSessions(affected, row.reporting, row.affected_fixed, row.affected_tied),
   affectedWithCapture: latestSessions(reached, row.reached_reporting, row.reached_fixed, row.reached_tied),
  },
  traffic: { sessionReportsOnFixedRelease: row.traffic, reportsWithUnknownTiming: row.unplaced },
  instrumentation: { flow, exposedOnFixedRelease: exposed, withCapture: capturing, lastCapturedReport: row.last_captured, withoutCapture: exposed - capturing, baselineExposed: baseline, baselineFirstReportedSinceDeploy: row.late, baselineFailed: failed, baselineRate: rate, baselineRateLowerBound: bound },
  captureGap: { loss, groupingChanged: !!row.grouping_changed, retentionInWindow: !!row.retention_gap, usersWithoutCapture: exposed - capturing, unattributedEvents: unattributed, missingReleaseEvents: row.missing, uncertainOrderEvents: row.uncertain },
  olderReleaseEvents: { events: row.older, sample: JSON.parse(row.older_sample) },
  timeConflicts: { events: row.conflicts, sample: JSON.parse(row.conflict_sample) },
  recurrence: { events: row.recurrences, users: row.recurring_users, previouslyAffected: row.recurring_affected, sample: JSON.parse(row.recurrence_sample) },
  expectedFailuresIfUnfixed: bound === null ? null : bound * capturing, chanceOfNoFailureIfUnfixed: chance,
 };
 const result = (verdict: 'reached' | 'recurred' | 'inconclusive', reasons: Reason[]) => ({
  verdict, verdictScope: 'exposure', currentUse: 'unknown', reasons, deployment: deployed, denominators, limits: EXPOSURE_LIMITS, receiptLimits: RECEIPT_LIMITS,
 });
 const reasons: Reason[] = [];
 if (row.grouping_changed) reasons.push({ code: 'grouping_changed', reason: 'Corrections or grouping rules changed how failures are grouped. Future reports may go to a different issue.' });
 if (row.retention_gap) reasons.push({ code: 'retention_in_window', reason: 'Project retention removed errors with a cutoff after deployment. Coverage of this window is uncertain.' });
 if (row.missing) reasons.push({ code: 'missing_release', reason: `${row.missing} error${row.missing === 1 ? '' : 's'} arrived without a release since deployment. Whether the build included the fix is unknown.` });
 if (row.uncertain) reasons.push({ code: 'release_order_unknown', reason: 'A release policy edit obscures the order at capture. At least one occurrence could be from an older or a later release.' });
 if (row.conflicts) reasons.push({ code: 'event_time_conflict', reason: `Excluded ${row.conflicts} possible recurrence${row.conflicts === 1 ? '' : 's'} with client time before deployment or after receipt. Delayed delivery or a clock error could explain the difference.` });
 if (row.recurrences) return result('recurred', [{ code: 'recurred', reason: `${row.recurrences} event${row.recurrences === 1 ? '' : 's'} of this failure arrived from release ${deployed.release} or later in ${deployed.environment} since deployment.` }, ...reasons]);
 if (!capturing) reasons.push({ code: 'no_exposure', reason: `No client with error capture has reported reaching ${flow} on ${deployed.release} or later since the deploy.` });
 if (rate === null) reasons.push({ code: 'no_baseline', reason: `There is no pre-fix failure rate for ${flow}. ${baseline ? 'No pre-deploy failure matches a flow report from the same client, release and build.' : 'No client reported reaching it on an older release.'}` });
 else if (capturing && chance! >= CHANCE_LIMIT) reasons.push({ code: 'exposure_too_low', reason: `Exposure is too low. With ${capturing} client${capturing === 1 ? '' : 's'} reporting the flow with capture and a baseline of ${failed} of ${baseline} (95% lower bound ${(bound! * 100).toFixed(2)}%), the chance of no failures if nothing changed was ${(chance! * 100).toFixed(2)}%.` });
 if (capturing && !reached) reasons.push({ code: 'affected_not_reached', reason: `No previously affected client has reported reaching ${flow} with capture on the fixed release or later.` });
 if (loss.length) reasons.push({ code: 'capture_gap', reason: `Capture evidence is incomplete (${loss.map(row => `${row.reason} ${row.count}`).join(', ')}). Reports were refused, the SDK discarded errors, or retained exposure rows were discarded during the measurement window.` });
 if (reasons.length) return result('inconclusive', reasons);
 return result('reached', [{ code: 'reached', reason: `${reached} of ${affected} previously affected clients reported ${flow} with capture on the fixed release or later. No recurrence was observed in this window. Assuming ${capturing} comparable, independent clients at the baseline lower bound, the chance of no failures was below the ${CHANCE_LIMIT * 100}% exposure threshold.` }]);
}
