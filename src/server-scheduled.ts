import { scheduledDue, scheduledFollowUp } from './domain/scheduled/due';
import { firstPiece, meterCalls, noticeCalls, recordWaiting, shareRun, type Work } from './domain/scheduled/calls';
import { runtimeBindings, type Bindings } from './auth/bindings';
import { demoAlertWork } from './server-alert-work';
import type { AlertEnvironment } from './domain/alerts/types';

const alertStages = [
 'recoverMail', 'snoozes', 'providerEvents', 'importedRules', 'spikes', 'transactions',
 'metrics', 'people', 'releaseQuiet', 'hold', 'expand', 'webhooks', 'oncall', 'mail', 'history',
] as const;

/** One minute's work. Every stage asks `share` before it starts a piece, so a run of any size stays within the calls
 * of one invocation and leaves the rest to the next minute. Only an accepted erasure is not counted. */
export async function scheduled(event: ScheduledController, bindings: Bindings & AlertEnvironment, execution: ExecutionContext) {
 const env = runtimeBindings(bindings) as Bindings & AlertEnvironment;
 const time = event.scheduledTime;
 const meter = meterCalls(env.DB), metered = {...env, DB: meter.db};
 const due = await scheduledDue(metered.DB, time);
 let alertsChanged = false, privateCalls = 0;
 const waiting: Work[] = JSON.parse(due.waiting);
 const share = shareRun(() => meter.used()+privateCalls,
  waiting.filter(work => work in firstPiece && (work === 'followUp' ? due.followUp || due.close : due[work])));
 // Accepted erasure jobs continue here after the client disconnects, even when
 // an earlier scheduled step fails.
 try {
  try {
   const alerts = alertStages.some(stage => due[stage]);
   if (due.deployments) await (await import('./domain/deployments/timeouts')).deploymentTimeouts(metered,time,
    share.for('deployments', alerts ? firstPiece.webhooks : 0));
   if (alerts) {
    alertsChanged = true; // A failed dispatcher may already have committed work.
    const alertWork = env.RER_DEMO==='1' ? demoAlertWork(env) : execution.exports.SpoolAlertWork;
    alertsChanged = await (await import('./domain/alerts/dispatch')).runAlerts(metered,time,due,alertWork,share,calls => { privateCalls += calls; });
   }
   if (due.replay && share.room()(3)) {
    const [{expireReplayCalls},{dropFinishedPayloads}] = await Promise.all([import('./modules/agent-door/erasure'), import('./modules/agent-door/held-payload')]);
    await expireReplayCalls({options:{db:metered.DB},now:()=>time});
    await dropFinishedPayloads({options:{db:metered.DB},now:()=>time});
   }
  } finally {
   // A broken dispatcher must not prevent independent operator follow-up.
   if (due.retention) await (await import('./domain/retention-schedule')).scheduledRetention(metered.DB,time,metered,share.for('retention'));
   if (due.suppression) await (await import('./domain/suppression/schedule')).scheduleSuppression(metered,time,share.for('suppression'));
   const followUp = (due.deployments || alertsChanged || due.retention || due.suppression) && share.last(1)
    ? await scheduledFollowUp(metered.DB,time) : due;
   if ((followUp.followUp || followUp.close) && share.for('followUp')(firstPiece.followUp)) {
    const {scanFollowUp, closeFollowUp} = await import('./domain/follow-up/scan');
    if (followUp.followUp) await scanFollowUp(metered,time,share.room('followUp'));
    else await closeFollowUp(metered,time);
   }
   if (due.capacity) await (await import('./domain/alerts/capacity-notices')).queueCapacityNotices(metered,time,share.for('capacity'));
   if (due.digests) await (await import('./domain/alerts/digests')).queueDigests(metered,time,share.for('digests'));
   if (due.scheduledMail || due.digests || due.snoozes || due.oncall || due.capacity)
    await (await import('./domain/alerts/scheduled-mail')).scheduledMail(metered,time,share.for('scheduledMail'));
   const queueFollowUp = (followUp.notices || followUp.followUp) && share.room('sendNotices')(2);
   if (due.sendNotices || queueFollowUp) {
    const {queueNotices, dispatchNotices} = await import('./domain/follow-up/notices');
    if (queueFollowUp) await queueNotices(metered,time);
    // Notices take what the run has left; the rest go out with the next minute's run.
    const room = share.for('sendNotices');
    if (room(firstPiece.sendNotices)) await dispatchNotices(metered,time,undefined,undefined,() => room(noticeCalls));
   }
  }
 } finally {
  try {
   await recordWaiting(metered.DB,waiting,share.unserved(),time);
   if (due.browserArchives && share.last(5)) await (await import('./domain/archive-pages')).expireBrowserArchives(metered.DB,time);
   if (time % 900000 < 60000 && share.last(2)) await (await import('./domain/scheduled/auth-limits')).expireAuthLimits(metered,time,share.last);
   if (due.staleExports && share.last(10)) await (await import('./domain/archive-sweep')).sweepStaleExports(metered.DB,time);
  } finally {
   if (due.erasure) {
    const [{erasureStanding}, {continueErasures}] = await Promise.all([
     import('./domain/agent-door/erasure-standing'), import('./domain/erasure/sweep'),
    ]);
    await continueErasures(env.DB, Date.now() + 20_000,env.SESSION_SECRET,accepted=>erasureStanding(env,accepted));
   }
  }
 }
}
