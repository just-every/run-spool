import { agentMailFrom } from './mail-config';
import { mailTransport } from './mail-transport';
import type { AlertEnvironment } from './types';

export type MailSend = {id: string; message: string; attribution: string | null; claimUntil: number};
// A null status is a send whose response was lost; `lapsed` is a message never sent because its claim ran out.
export type MailSent = {id: string; status: string | null; code: string | null; receipt: string | null; finished: number; lapsed?: true};

/** Sends claimed alert messages in order through the configured provider. It
 * touches no database: the caller claimed each message and records each result. */
export async function sendMailMessages(env: AlertEnvironment, items: MailSend[], clock: () => number): Promise<MailSent[]> {
 const mail = mailTransport(env), sent: MailSent[] = [];
 for (const item of items) {
  if (item.claimUntil <= clock()) { sent.push({id: item.id, status: null, code: null, receipt: null, finished: clock(), lapsed: true}); continue; }
  let status: string | null = null, code: string | null = null, receipt: string | null = null;
  try {
   const message = JSON.parse(item.message);
   if (item.attribution) {
    const source = JSON.parse(item.attribution);
    message.from = agentMailFrom(message.from, source);
    message.text += `\n\nPrepared by ${source.preparedBy.label}.` + (source.approvers.length ? ` Approved by ${source.approvers.map((person: {name: string}) => person.name).join(', ')}.` : '');
   }
   const result = await mail.send(message);
   status = result.status; code = result.code ?? null; receipt = result.providerMessageId ?? null;
  } catch { /* A send started: the response cannot establish failure. */ }
  sent.push({id: item.id, status, code, receipt, finished: clock()});
 }
 return sent;
}
