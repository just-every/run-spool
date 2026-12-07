import type { approvalView } from '../../modules/agent-door/approvals.ts'
import type { reviewView } from '../../modules/agent-door/reviews.ts'
import type { ApprovalDisplaySummary, Runtime } from '../../modules/agent-door/types.ts'
import { pageScript, pageStyle } from '../../modules/agent-door/page-style.ts'
import { isIdentifier, words } from '../../modules/agent-door/page-words.ts'

type Approval = ReturnType<typeof approvalView>
type Review = ReturnType<typeof reviewView>
export const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
export const pretty = (value: unknown) => escape(JSON.stringify(value, null, 2))
export const segment = (value: string) => escape(encodeURIComponent(value))
export const attribution = (item: Approval | Review) => {
  const by = item.prepared_by
  return typeof by.agent === 'string' ? `${by.agent} for ${by.for}` : `${by.agent.name} for ${typeof by.for === 'string' ? by.for : by.for.name}`
}
// The server writes UTC; the page script rewrites every <time> and the zone line in the viewer's own zone.
const utc = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const time = (value: string | number) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : `<time datetime="${date.toISOString()}">${escape(utc.format(date))}</time>`
}
export const zone = '<p class="meta" data-time-zone>Times are UTC.</p>'
export const action = (url: string, label: string, attributes = '', fields = '') => `<form action="${escape(url)}" method="post" data-json-action>${fields}<button type="submit" ${attributes}>${escape(label)}</button></form>`
export const empty = (text: string) => `<p class="muted">${escape(text)}</p>`
export const uriOf = (summary: ApprovalDisplaySummary | undefined) => summary && 'uri' in summary ? summary.uri : undefined
const list = (items: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(items)
const money = ({ value, currency }: { value: number; currency: string }) => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).format(value) } catch { return `${value} ${currency}` }
}

/** Arguments as a field table: words for keys, ids small, never JSON. */
function fieldValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.some(item => item !== null && typeof item === 'object') ? `<ul>${value.map(item => `<li>${fieldValue(item)}</li>`).join('')}</ul>` : escape(value.map(item => typeof item === 'boolean' ? item ? 'Yes' : 'No' : String(item)).join(', ')) || 'None'
  if (typeof value === 'object') return fields(value as Record<string, unknown>)
  return escape(value)
}
function fields(record: Record<string, unknown>): string {
  const entries = Object.entries(record)
  return entries.length ? `<dl class="fields">${entries.map(([key, value]) => `<div${isIdentifier(key) ? ' class="id"' : ''}><dt>${escape(words(key))}</dt><dd>${fieldValue(value)}</dd></div>`).join('')}</dl>` : '<p>None</p>'
}

export function actionSummary(summary: ApprovalDisplaySummary | undefined): string {
  if (!summary) return '<p data-approval-summary class="muted">No details were recorded.</p>'
  const native = summary.nativeTarget
  const record = (id?: string) => native && native.id !== id ? `<p class="id">${escape(words(native.kind))} ${escape(native.id)}</p>` : ''
  if ('arguments' in summary) return `<div data-approval-summary>${fields(summary.arguments)}${record()}</div>`
  if ('uri' in summary) return `<div data-approval-summary><p class="id">${escape(summary.uri)}</p>${record()}</div>`
  const { target } = summary, lines: string[] = []
  if (target?.name || target?.email) lines.push(`<p class="target">${escape(target.name ?? target.email)}${target.name && target.email ? ` <span class="meta">${escape(target.email)}</span>` : ''}</p>`)
  const recipients = summary.recipients?.filter(recipient => recipient !== target?.email) ?? []
  if (recipients.length) lines.push(`<p>To ${escape(list(recipients))}</p>`)
  if (summary.amount) lines.push(`<p>Amount ${escape(money(summary.amount))}</p>`)
  if (summary.payee) lines.push(`<p>Pays ${escape(summary.payee)}</p>`)
  if (summary.role) lines.push(`<p>Role: ${escape(summary.role)}</p>`)
  if (summary.items?.length) lines.push(`<ul class="items">${summary.items.map(item => `<li>${escape(item)}</li>`).join('')}</ul>`)
  if (target?.id) lines.push(`<p class="id">ID ${escape(target.id)}</p>`)
  return `<div data-approval-summary>${lines.join('')}${record(target?.id)}</div>`
}

export function shell(rt: Runtime, title: string, content: string, status = 200, current = false): Response {
  const nonce = crypto.randomUUID().replaceAll('-', '')
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · ${escape(rt.options.name)}</title><style nonce="${nonce}">${pageStyle}</style><link rel="stylesheet" href="/rer-theme.css"></head><body><a class="skip" href="#main">Skip to content</a><header><a href="/app">${escape(rt.options.name)}</a><nav aria-label="Main"><a href="/agents"${current ? ' aria-current="page"' : ''}>Agents</a></nav></header><main id="main"><div id="action-status" class="status" role="status" aria-live="polite" tabindex="-1"></div>${content}<noscript>Turn on JavaScript to approve, decline or save.</noscript></main><script nonce="${nonce}">${pageScript}</script></body></html>`, {
    status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
      'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'` },
  })
}
