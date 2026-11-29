import { WorkerEntrypoint } from 'cloudflare:workers';
import { runtimeBindings, type Bindings } from './auth/bindings';
import type { AlertEnvironment, ImmediateAlertWork, MailExpansionIntent, MailIntent, QueuedAlertMail, ScheduledAlertWork } from './domain/alerts/types';

declare global {
 namespace Cloudflare {
  interface GlobalProps {mainModule: typeof import('./server');}
 }
}

type Environment = Bindings & AlertEnvironment;

async function spikes(env: Environment, time: number, lastRule: string, allowance: number) {
 const {evaluateSpikes} = await import('./domain/alerts/spikes');
 return evaluateSpikes(env,time,lastRule,allowance);
}
async function expandMail(env: Environment, project: string, intents: MailExpansionIntent[], time: number, allowance: number, advance: boolean) {
 const {expandProjectMail}=await import('./domain/alerts/dispatch');
 return expandProjectMail(env,project,intents,time,allowance,advance);
}
async function deliverMail(env: Environment, jobs: QueuedAlertMail[], time: number, started: number, allowance: number) {
 const {deliverMailJobs} = await import('./domain/alerts/mail-delivery');
 return deliverMailJobs(env,jobs,()=>time+Date.now()-started,allowance);
}

// The demo loader already runs scheduled work inside its own Durable Object
// and its database is scoped to that invocation.
export function demoAlertWork(env: Environment): ScheduledAlertWork {
 return {
  spikes: (time,lastRule,allowance) => spikes(env,time,lastRule,allowance),
  expandMail: (project,intents,time,allowance,advance) => expandMail(env,project,intents,time,allowance,advance),
  deliverMail: (jobs,time,started,allowance) => deliverMail(env,jobs,time,started,allowance),
 };
}

// Private loopback entrypoints give spike evaluation, each project's mail
// expansion and a run's mail delivery separate CPU budgets. Each reports the D1
// calls it made so the minute run keeps its total within its allowance.
export class SpoolAlertWork extends WorkerEntrypoint<Environment> implements ScheduledAlertWork, ImmediateAlertWork {
 spikes(time: number, lastRule: string, allowance: number) {
  return spikes(runtimeBindings(this.env),time,lastRule,allowance);
 }
 expandMail(project: string, intents: MailExpansionIntent[], time: number, allowance: number, advance: boolean) {
  return expandMail(runtimeBindings(this.env),project,intents,time,allowance,advance);
 }
 deliverMail(jobs: QueuedAlertMail[], time: number, started: number, allowance: number) {
  return deliverMail(runtimeBindings(this.env),jobs,time,started,allowance);
 }
 async deliverAdmitted(id: string) {
  const {dispatchAdmitted}=await import('./domain/alerts/dispatch');
  return dispatchAdmitted(runtimeBindings(this.env),id,this.ctx.exports.SpoolAlertWork);
 }
 async expandAdmittedMail(intents: MailIntent[]) {
  const {expandAdmittedMail}=await import('./domain/alerts/dispatch');
  return expandAdmittedMail(runtimeBindings(this.env),intents);
 }
}
