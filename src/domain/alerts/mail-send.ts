import branding from '../../branding.json';
import { activeOwnerEmail, ownerMailbox } from './owner-mailbox';
import { agentMailFrom } from './mail-config';
import { mailTransport } from './mail-transport';
import type { AlertEnvironment } from './types';

export type MailSend = {id: string; message: string; attribution: string | null; claimUntil: number; ownerClaim?: string; raised?: number};
// A null status is a send whose response was lost; `lapsed` is a message never sent because its claim ran out.
export type MailSent = {id: string; status: string | null; code: string | null; receipt: string | null; finished: number; lapsed?: true};

/** Sends claimed alert messages in order through the configured provider. It
 * rechecks an installation-owner route immediately before its individual send. */
export async function sendMailMessages(env: AlertEnvironment, items: MailSend[], clock: () => number): Promise<MailSent[]> {
 const mail = mailTransport(env), sent: MailSent[] = [];
 for (const item of items) {
  if (item.ownerClaim) {
   const current = await env.DB.prepare(`SELECT 1 FROM alert_mail_jobs j
    JOIN alert_intents i ON i.id=j.id AND i.project=j.project
    JOIN alert_rules r ON r.project=i.project AND r.id=i.rule_id AND r.revision=i.rule_revision AND r.enabled=1
    JOIN alert_destinations d ON d.project=r.project AND d.id=r.destination AND d.id=i.destination
    WHERE j.id=? AND j.claim=? AND j.state='sending' AND i.state<>'snoozed' AND d.recipient=?
    AND j.message=? AND json_array_length(j.message,'$.to')=1 AND json_extract(j.message,'$.to[0]')=${activeOwnerEmail}
    AND coalesce(json_array_length(j.message,'$.cc'),0)=0 AND coalesce(json_array_length(j.message,'$.bcc'),0)=0`)
    .bind(item.id,item.ownerClaim,ownerMailbox,item.message).first();
   if (!current) {
    sent.push({id:item.id,status:'blocked',code:'recipient_authority_changed',receipt:null,finished:clock()});
    continue;
   }
  }
  if (item.claimUntil <= clock()) { sent.push({id: item.id, status: null, code: null, receipt: null, finished: clock(), lapsed: true}); continue; }
  let status: string | null = null, code: string | null = null, receipt: string | null = null;
  try {
   const message = JSON.parse(item.message);
   if (item.attribution) {
    const source = JSON.parse(item.attribution);
    message.from = agentMailFrom(message.from, source);
    message.text += `\n\nPrepared by ${source.preparedBy.label}.` + (source.approvers.length ? ` Approved by ${source.approvers.map((person: {name: string}) => person.name).join(', ')}.` : '');
   }
   const late = item.raised === undefined ? message : {...message, text: `This alert is late. ${branding.name} raised it at ${new Date(item.raised).toISOString()} and could not send it sooner.\n\n${message.text}`};
   let result = await mail.send(late);
   // The provider keeps a mail with other text under this key: an earlier try, before it was late, went out.
   // Repeating that text returns its acceptance and sends nothing.
   if (late !== message && result.code === 'idempotency_conflict' && item.claimUntil > clock()) result = await mail.send(message);
   status = result.status; code = result.code ?? null; receipt = result.providerMessageId ?? null;
  } catch { /* A send started: the response cannot establish failure. */ }
  sent.push({id: item.id, status, code, receipt, finished: clock()});
 }
 return sent;
}
