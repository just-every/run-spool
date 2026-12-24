import { WorkerEntrypoint } from 'cloudflare:workers';
import { runtimeBindings, type Bindings } from './auth/bindings';
import type { AlertEnvironment, ImmediateAlertWork, MailDeliveryWork, MailExpansionIntent, MailIntent, ScheduledAlertWork } from './domain/alerts/types';
import type { MailSend } from './domain/alerts/mail-send';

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
async function deliverMail(env: Environment, work: MailDeliveryWork, time: number, allowance: number, ask: boolean) {
 const {dispatchBoundMail} = await import('./domain/alerts/mail');
 return dispatchBoundMail(env,time,work,allowance,undefined,ask);
}
async function sendMail(env: Environment, items: MailSend[], time: number, started: number) {
 const {sendMailMessages} = await import('./domain/alerts/mail-send');
 return sendMailMessages(env,items,()=>time+Date.now()-started);
}

// The demo loader already runs scheduled work inside its own Durable Object
// and its database is scoped to that invocation.
export function demoAlertWork(env: Environment): ScheduledAlertWork {
 const work: ScheduledAlertWork = {
  spikes: (time,lastRule,allowance) => spikes(env,time,lastRule,allowance),
  expandMail: (project,intents,time,allowance,advance) => expandMail(env,project,intents,time,allowance,advance),
  deliverMail: (time,allowance,ask) => deliverMail(env,work,time,allowance,ask),
  sendMail: (items,time,started) => sendMail(env,items,time,started),
 };
 return work;
}

// Private loopback entrypoints give spike evaluation, each project's mail
// expansion, a run's mail delivery and every few provider sends separate CPU
// budgets. Each reports the D1 calls it made, so the minute run keeps its total
// within its allowance, including the final owner checks made by the senders.
export class SpoolAlertWork extends WorkerEntrypoint<Environment> implements ScheduledAlertWork, ImmediateAlertWork {
 spikes(time: number, lastRule: string, allowance: number) {
  return spikes(runtimeBindings(this.env),time,lastRule,allowance);
 }
 expandMail(project: string, intents: MailExpansionIntent[], time: number, allowance: number, advance: boolean) {
  return expandMail(runtimeBindings(this.env),project,intents,time,allowance,advance);
 }
 deliverMail(time: number, allowance: number, ask: boolean) {
  return deliverMail(runtimeBindings(this.env),this.ctx.exports.SpoolAlertWork,time,allowance,ask);
 }
 sendMail(items: MailSend[], time: number, started: number) {
  return sendMail(runtimeBindings(this.env),items,time,started);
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
