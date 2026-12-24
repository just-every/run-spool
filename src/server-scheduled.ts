import { scheduledDue, scheduledFollowUp } from './domain/scheduled/due';
import { agentWork, firstPiece, isAgentWork, meterCalls, noticeCalls, recordWaiting, shareRun, takeTurn, type AgentWork, type Work } from './domain/scheduled/calls';
import { runtimeBindings, type Bindings } from './auth/bindings';
import { demoAlertWork } from './server-alert-work';
import type { AlertEnvironment } from './domain/alerts/types';

const alertStages = [
 'recoverMail', 'snoozes', 'providerEvents', 'importedRules', 'spikes', 'transactions',
 'metrics', 'people', 'releaseQuiet', 'hold', 'expand', 'webhooks', 'oncall', 'mail', 'history',
] as const;

/** Does one piece of agent work, and says whether there was one. */
async function agentTurn(env: Bindings & AlertEnvironment, work: AgentWork, time: number): Promise<boolean> {
 const kind = agentWork[work], turn = takeTurn(env.DB,work);
 if (kind === 'retention') return (await import('./domain/retention-schedule')).scheduledRetention(env.DB,time,env,undefined,undefined,turn);
 return (await import('./domain/agent-door/standing')).standingTurn(env,kind,time,turn);
}

/** One minute's work. Every stage asks `share` before it starts a piece, so a run of any size stays within the calls
 * of one invocation and leaves the rest to the next minute. Only an accepted erasure is not counted. */
export async function scheduled(event: ScheduledController, bindings: Bindings & AlertEnvironment, execution: ExecutionContext) {
 const env = runtimeBindings(bindings) as Bindings & AlertEnvironment;
 const time = event.scheduledTime;
 const meter = meterCalls(env.DB), metered = {...env, DB: meter.db};
 const due = await scheduledDue(metered.DB, time);
 let alertsChanged = false, privateCalls = 0;
 const queue: [Work | AgentWork, number][] = JSON.parse(due.waiting), waiting = queue.map(([work]) => work);
 const wanted = {...due, followUp: due.followUp || due.close, sendNotices: due.sendNotices || due.notices};
 const share = shareRun(() => meter.used()+privateCalls, waiting.filter((work): work is Work => work in firstPiece && !!wanted[work as Work]));
 // The turn of agent work that waited longest. When there is none to do any more, this is a run like any other.
 const turn = isAgentWork(waiting[0]) && queue[0][1] <= time ? waiting[0] : undefined;
 let kept = !!turn;
 // Accepted erasure jobs continue here after the client disconnects, even when
 // an earlier scheduled step fails.
 try {
  if (turn) kept = await agentTurn(metered,turn,time);
  if (!kept) try {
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
   if (due.retention) await (await import('./domain/retention-schedule')).scheduledRetention(metered.DB,time,metered,share.for('retention'),() => share.agent('agentRetention'));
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
    if (room(noticeCalls+2)) await dispatchNotices(metered,time,undefined,undefined,() => room(noticeCalls),() => share.agent('agentNotice'));
   }
  }
 } finally {
  try {
   // A run kept for agent work leaves all the others their place.
   const others = waiting.filter(work => work !== turn);
   await recordWaiting(metered.DB,others,kept ? others : share.unserved(others),time);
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
