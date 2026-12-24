import { scheduledDue, scheduledFollowUp } from './domain/scheduled/due';
import { alertCalls, meterCalls, noticeCalls, runCalls } from './domain/scheduled/calls';
import { runtimeBindings, type Bindings } from './auth/bindings';
import { demoAlertWork } from './server-alert-work';
import type { AlertEnvironment } from './domain/alerts/types';

const alertStages = [
 'recoverMail', 'snoozes', 'providerEvents', 'importedRules', 'spikes', 'transactions',
 'metrics', 'people', 'releaseQuiet', 'hold', 'expand', 'webhooks', 'oncall', 'mail', 'history',
] as const;

export async function scheduled(event: ScheduledController, bindings: Bindings & AlertEnvironment, execution: ExecutionContext) {
 const env = runtimeBindings(bindings) as Bindings & AlertEnvironment;
 const time = event.scheduledTime;
 const meter = meterCalls(env.DB), metered = {...env, DB: meter.db};
 const due = await scheduledDue(metered.DB, time);
 let alertsChanged = false, alertsUsed = 0;
 const room = (calls: number) => alertsUsed+meter.used()+calls <= runCalls;
 // Accepted erasure jobs continue here after the client disconnects, even when
 // an earlier scheduled step fails.
 try {
  try {
   if (due.deployments) await (await import('./domain/deployments/timeouts')).deploymentTimeouts(metered,time);
   if (alertStages.some(stage => due[stage])) {
    alertsChanged = true; // A failed dispatcher may already have committed work.
    alertsUsed = alertCalls;
    const alertWork = env.RER_DEMO==='1' ? demoAlertWork(env) : execution.exports.SpoolAlertWork;
    alertsChanged = await (await import('./domain/alerts/dispatch')).runAlerts(env,time,due,alertWork,calls => { alertsUsed = calls; });
   }
   if (due.replay) {
    const [{expireReplayCalls},{dropFinishedPayloads}] = await Promise.all([import('./modules/agent-door/erasure'), import('./modules/agent-door/held-payload')]);
    await expireReplayCalls({options:{db:env.DB},now:()=>time});
    await dropFinishedPayloads({options:{db:env.DB},now:()=>time});
   }
  } finally {
   // A broken dispatcher must not prevent independent operator follow-up.
   if (due.retention) await (await import('./domain/retention-schedule')).scheduledRetention(metered.DB,time,metered,room);
   if (due.suppression) await (await import('./domain/suppression/schedule')).scheduleSuppression(metered,time);
   const followUp = due.deployments || alertsChanged || due.retention || due.suppression
    ? await scheduledFollowUp(metered.DB,time) : due;
   if (followUp.followUp || followUp.close) {
    const {scanFollowUp, closeFollowUp} = await import('./domain/follow-up/scan');
    if (followUp.followUp) await scanFollowUp(metered,time);
    else await closeFollowUp(metered,time);
   }
   if (due.capacity) await (await import('./domain/alerts/capacity-notices')).queueCapacityNotices(metered,time,room);
   if (due.digests) await (await import('./domain/alerts/digests')).queueDigests(metered,time);
   if (due.scheduledMail || due.digests || due.snoozes || due.oncall || due.capacity) {
    const {scheduledMail,scheduledMailCalls} = await import('./domain/alerts/scheduled-mail');
    // Reading the queues takes two calls and is of no use without room for a mail.
    if (room(scheduledMailCalls+2)) await scheduledMail(metered,time,() => room(scheduledMailCalls));
   }
   const queueFollowUp = followUp.notices || followUp.followUp;
   if (due.sendNotices || queueFollowUp) {
    const {queueNotices, dispatchNotices} = await import('./domain/follow-up/notices');
    if (queueFollowUp) await queueNotices(metered,time);
    // Notices take what the run has left; the rest go out with the next minute's run.
    await dispatchNotices(metered,time,undefined,undefined,() => room(noticeCalls));
   }
  }
 } finally {
  try {
   if (due.browserArchives) await (await import('./domain/archive-pages')).expireBrowserArchives(env.DB,time);
   if (time % 900000 < 60000 && room(2)) await (await import('./domain/scheduled/auth-limits')).expireAuthLimits(env,time);
   if (due.staleExports) await (await import('./domain/archive-sweep')).sweepStaleExports(env.DB,time);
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
