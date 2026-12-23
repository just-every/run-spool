import type { Person, Runtime } from '../../modules/agent-door/types.ts'
import { action, actionSummary, escape, segment, time } from './legacy-view'
import { mayAnswer, needsYes, sendingNote, type Sending } from './standing-view'

const some = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const names = (list: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(list)
/** What a person can do when a yes alone does not help. */
const remedy = (rule: Sending) => {
  const own = rule.kind === 'alert' ? `save the rule yourself in <a href="/projects/${segment(rule.project)}/alerts">Alerts</a>, and it sends as yours` : 'choose the alternate yourself in Alerts, and it sends as yours'
  if (rule.state !== 'held') return ''
  if (rule.code === 'agents_paused') return ''
  if (['policy_unavailable', 'policy_unset', 'policy_blocked', 'effect_surface_unsupported'].includes(rule.code ?? '')) return `<p>Change the agent policy, or ${own}.</p>`
  if (rule.code === 'destination_unavailable') return `<p>Choose another destination in <a href="/projects/${segment(rule.project)}/alerts">Alerts</a>.</p>`
  return `<p>To keep it, ${own}.</p>`
}
const status = (rule: Sending) => `${rule.yes ? `${escape(names(rule.yes.by))} said yes on ${time(rule.yes.at)}. ` : ''}${escape(sendingNote(rule))}`
function entry(rule: Sending, eligible: boolean) {
  const facts = [rule.waiting && `${some(rule.waiting, 'message waits', 'messages wait')}`, rule.unsent && `${some(rule.unsent, 'message was', 'messages were')} not sent in the last 7 days`].filter(Boolean)
  const ask = rule.summary && eligible && (rule.state === 'each' && rule.code !== 'asks_for_each' || rule.newcomers.length > 0)
  const fields = `<input type="hidden" name="revision" value="${rule.revision}"><input type="hidden" name="summary_sha256" value="${escape(rule.summary_sha256)}">`
  const button = ask ? `<div class="actions">${action(`/api/projects/${encodeURIComponent(rule.project)}/alerting/sending/${rule.kind}/${encodeURIComponent(rule.id)}`, rule.newcomers.length ? 'Tell them too' : 'Let it send by itself', 'data-sending-yes', fields)}</div>` : ''
  // The rule is named above; its yes covers the whole summary.
  const terms = rule.summary ? actionSummary({ ...rule.summary, target: undefined, nativeTarget: undefined }) : ''
  const text = !terms || ask ? terms : `<details><summary>What it sends</summary>${terms}</details>`
  return `<li data-sending="${escape(`${rule.kind}:${rule.id}`)}" data-sending-state="${rule.state}"><p class="row-title">${escape(rule.kind === 'followup' ? 'Overdue work' : rule.name)}</p><p class="meta">${escape(rule.projectName)} · saved by ${escape(rule.preparedBy)}</p><p>${status(rule)}</p>${facts.length ? `<p>${escape(names(facts as string[]))}.</p>` : ''}${rule.newcomers.length ? `<p>Not told yet: ${escape(names(rule.newcomers))}. They joined after the rule was approved. With your yes they hear of the next alert too.</p>` : ''}${remedy(rule)}${text}${button}${rule.state === 'each' && !eligible && rule.code !== 'asks_for_each' ? '<p class="meta">Someone else has to answer this under the agent policy.</p>' : ''}</li>`
}
export type Sent = { urgent: boolean; html: string; pause: string }
/** The alert rules agents saved: which send by themselves, which wait, and one yes for each. */
export async function sendingSection(rt: Runtime, person: Person, rules: Sending[], manages: boolean): Promise<Sent> {
  const shown: Array<{ rule: Sending; eligible: boolean }> = []
  for (const rule of rules) {
    const eligible = rule.approvers.length > 0 && await mayAnswer(rt, person, rule)
    if (manages || eligible || rule.sponsor === person.id) shown.push({ rule, eligible })
  }
  if (!shown.length) return { urgent: false, html: '', pause: '' }
  const urgent = shown.some(({ rule }) => needsYes(rule)), projects = [...new Map(shown.map(({ rule }) => [rule.project, rule.projectName]))]
  const choice = ([project, name]: [string, string]) => {
    const each = shown.some(({ rule }) => rule.project === project && rule.code === 'asks_for_each')
    if (!each && !shown.some(({ rule }) => rule.project === project && rule.approvers.length)) return ''
    return action(`/api/projects/${encodeURIComponent(project)}/alerting/sending/${each ? 'by-rule' : 'each'}`, `${each ? 'Approve by rule again' : 'Ask me for each message'}${projects.length > 1 ? ` in ${name}` : ''}`, 'data-sending-choice class="secondary"')
  }
  const choices = manages ? projects.map(choice).join('') : '', asked = shown.some(({ rule }) => rule.code === 'asks_for_each')
  // Beside Pause, because that is where someone looks to make messages stop.
  const pause = shown.some(({ rule }) => rule.yes) ? '<p data-agents-pause-note>Pausing agents does not stop the alert rules a person approved. <a href="#sending">Turning a rule off</a> ends its messages.</p>' : ''
  return { urgent, pause, html: `<section id="sending" aria-labelledby="sending-title"><h2 id="sending-title">Messages agents’ rules send</h2><ul class="stack">${shown.sort((a, b) => Number(needsYes(b.rule)) - Number(needsYes(a.rule))).map(({ rule, eligible }) => entry(rule, eligible)).join('')}</ul>${choices ? `<p>${asked ? 'You are asked for each message.' : 'You can also be asked for each message.'} This choice covers every rule of the project.</p><div class="actions">${choices}</div>` : ''}</section>` }
}
