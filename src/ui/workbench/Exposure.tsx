import type { exposureProof } from '../../domain/exposure/proof';
import { date } from './shared';

type Proof = Awaited<ReturnType<typeof exposureProof>>;
type Latest = Proof['denominators']['latestSessions']['all'];
const label = { reached: 'Exposure criterion met', recurred: 'Failure recurred', inconclusive: 'Exposure inconclusive' };
const percent = (value: number | null) => value === null ? 'unknown' : `${(value * 100).toFixed(2).replace(/\.00$/, '')}%`;
const chance = (value: number | null) => value === null ? 'unknown' : value < 0.0001 ? 'under 0.01%' : `about ${percent(value)}`;

function lastReports(latest: Latest, total: number) {
  if (latest.noReport === total) return 'No session reports';
  const parts = [`${latest.fixedOrLater} of ${total} on the fix or later`, `${latest.older} older`];
  if (latest.tied) parts.push(`${latest.tied} tied`);
  if (latest.noReport) parts.push(`${latest.noReport} with no report`);
  return parts.join(', ');
}

function Sessions({ group, total, ever, latest, received }: {
  group: string; total: number; ever: number; latest: Latest; received: number | null;
}) {
  return <tr>
    <th scope="row">{group}</th>
    <td data-label="Ever reported fix or later">{received === null ? 'Unknown' : `${ever} of ${total} (${percent(ever / total)})`}</td>
    <td data-label="Latest session per client">
      {lastReports(latest, total)}.
      {received !== null && <span>Last receipt {date(received)}</span>}
    </td>
  </tr>;
}

export function Exposure({ proof }: { proof: Proof }) {
  const { deployment, denominators: d } = proof;
  const { cohort, instrumentation: counts, rollout, latestSessions: latest } = d;
  return <div className={`callout verdict exposure ${proof.verdict}`}>
    <strong>{label[proof.verdict]} · {deployment.environment} since {date(deployment.at)}</strong>
    <ul>{proof.reasons.map(reason => <li key={reason.code}>{reason.reason}</li>)}</ul>
    <p>{proof.limits}</p>
    {rollout.usersSinceDeploy > 0 ? <>
      <p className="execution-meta">“Fix or later” means {deployment.release} or a release registered later. A session can omit the {counts.flow} flow.</p>
      <table className="data-table">
        <thead><tr><th scope="col">Clients</th><th scope="col">Ever reported fix or later</th><th scope="col">Latest session per client</th></tr></thead>
        <tbody>
          {cohort.affectedUsers > 0 && <Sessions group="Previously affected" total={cohort.affectedUsers}
            ever={cohort.everReportedFixedSession} latest={latest.affected} received={latest.lastAffectedReceived} />}
          <Sessions group="All reporting" total={rollout.usersSinceDeploy}
            ever={rollout.onFixedRelease} latest={latest.all} received={latest.lastReceived} />
        </tbody>
      </table>
    </> : <p>No session reports since deployment. Rollout is unknown.</p>}
    {latest.all.tied > 0 && <p>Tied clients reported both an older release and the fix or later at the same latest receipt time.</p>}
    <dl className="execution-facts">
      <div><dt>Previously affected clients</dt><dd>{cohort.affectedUsers
        ? <>{cohort.exposedOnFixedRelease} of {cohort.affectedUsers} reported {counts.flow} on the fix or later, {cohort.reachedOnFixedRelease} with capture.
          {cohort.reachedOnFixedRelease > 0 && <> Their latest sessions show {lastReports(latest.affectedWithCapture, cohort.reachedOnFixedRelease)}.</>}</>
        : 'No clients identified from older errors before deployment.'} {cohort.unattributedEvents > 0 && `${cohort.unattributedEvents} earlier error${cohort.unattributedEvents === 1 ? '' : 's'} had no client ID.`}</dd></div>
      <div><dt>Flow reports · {counts.flow}</dt><dd>{counts.withCapture} clients with capture on the fix or later, {counts.withoutCapture} without consistent capture. {counts.lastCapturedReport !== null && `Last with capture received ${date(counts.lastCapturedReport)}.`}</dd></div>
      <div><dt>Older release baseline</dt><dd>{counts.baselineExposed
        ? <>{counts.baselineFailed} of {counts.baselineExposed} clients had a pre-deployment error on the same release and build{counts.baselineRate !== null && ` (${percent(counts.baselineRate)})`}. {counts.baselineFirstReportedSinceDeploy > 0 && `${counts.baselineFirstReportedSinceDeploy} first reported the older flow after deployment.`}</>
        : 'No reports of this flow on older releases.'}</dd></div>
      <div><dt>If the fix changed nothing</dt><dd>{!counts.withCapture ? 'No captured flow reports to compare' : d.expectedFailuresIfUnfixed === null ? 'No supported failure rate' : `At the 95% lower bound of ${percent(counts.baselineRateLowerBound)}, about ${d.expectedFailuresIfUnfixed.toFixed(1)} failures expected. Chance of none ${chance(d.chanceOfNoFailureIfUnfixed)}.`}</dd></div>
      <div><dt>Traffic</dt><dd>{d.traffic.sessionReportsOnFixedRelease} confirmed session reports on the fix or later.{d.traffic.reportsWithUnknownTiming > 0 && ` Another ${d.traffic.reportsWithUnknownTiming} could fall on either side of deployment.`}</dd></div>
      {cohort.fixedOrLaterEventsBeforeDeploy > 0 && <div><dt>Errors before deployment</dt><dd>{cohort.fixedOrLaterEventsBeforeDeploy} on the fix or later, excluded from the baseline and recurrence count</dd></div>}
      <div><dt>Errors since deployment</dt><dd>{d.recurrence.events} on the fix or later, {d.olderReleaseEvents.events} on older releases{d.timeConflicts?.events > 0 && `, ${d.timeConflicts.events} with uncertain timing`}</dd></div>
      <div><dt>Capture gaps</dt><dd>{d.captureGap.loss.length ? d.captureGap.loss.map(row => `${row.reason} ${row.count}`).join(', ') : 'No refused or discarded reports recorded'}</dd></div>
    </dl>
    <p className="execution-meta">{proof.receiptLimits} Repairs check all environments from release registration.</p>
  </div>;
}
