import type { Sent } from './standing-page'
import { importApprovalTool } from '../sentry-import/import-approval'
import { importedAt, importProgress, type ImportProgress } from '../sentry-import/import-progress'
import type { AuditRow } from '../../modules/agent-door/audit.ts'
import { auditFilter } from './legacy-audit'
import { reviewList } from './legacy-history'
import { agentPage } from '../../modules/agent-door/pages.ts'
import { approvalDoor, type approvalView } from '../../modules/agent-door/approvals.ts'
import { businessRole } from '../../modules/agent-door/people.ts'
import { policyState, publicState, unanswered, declaredClasses, setupUrl } from '../../modules/agent-door/policy-store.ts'
import { CATALOGUE, classDefinition, type ClassId } from '../../modules/agent-door/policy/catalogue.ts'
import { SCHEMA, scopeFields, type PolicyDocument } from '../../modules/agent-door/policy/document.ts'
import { savedTool } from '../../modules/agent-door/resource-tool.ts'
import type { reviewView } from '../../modules/agent-door/reviews.ts'
import type { Person, PolicyState, Runtime } from '../../modules/agent-door/types.ts'
import { action, actionSummary, attribution, empty, escape, pretty, segment, shell, time, uriOf, zone } from './legacy-view'
import { actionName, activityOutcome, answers, className, decisionName, factsSentence, policyAnswer } from '../../modules/agent-door/page-words.ts'

type Approval = ReturnType<typeof approvalView>
type Review = ReturnType<typeof reviewView>
interface Count { class: string; decision: string; count: number }
const choice = (cls: ClassId) => `<div class="field" data-policy-question="${cls}"><label for="choice-${cls}">${escape(className(cls))}</label><p id="help-${cls}" class="meta">${escape(classDefinition(cls).when)}</p><select id="choice-${cls}" data-policy-class="${cls}" aria-describedby="help-${cls}" aria-errormessage="error-${cls}"><option value="">Choose…</option>${(['autonomous', 'review', 'approval', 'blocked'] as const).map(value => `<option value="${value}">${answers[value]}</option>`).join('')}</select><p id="error-${cls}" class="field-error" hidden>Choose an answer.</p></div>`
const paidAI = '<fieldset class="field" data-paid-ai aria-describedby="error-paid-ai"><legend>Can agents use paid AI?</legend><label class="choice"><input type="radio" name="paidAI" value="no"> No</label><label class="choice"><input type="radio" name="paidAI" value="yes"> Yes</label><p id="error-paid-ai" class="field-error" hidden></p></fieldset>'

function displayedAnswer(document: PolicyDocument, cls: ClassId, adopted: boolean) {
  if (!adopted) return policyAnswer(document, cls)
  const unscoped = (rule: PolicyDocument['rules'][number]) => scopeFields.every(field => rule[field] === undefined)
  const hasClassDefault = document.rules.some(rule => rule.class === cls && unscoped(rule))
  const rules = hasClassDefault ? document.rules.filter(rule => rule.class !== '*' || !unscoped(rule)) : document.rules
  return policyAnswer({...document, rules}, cls)
}

function setup(rt: Runtime, state: PolicyState, owner: boolean, waiting: number): string {
  const missing = unanswered(rt, state), current = publicState(rt, state)
  const classes = state.effectAdoption && state.document
    ? [...new Set(state.document.rules.flatMap(rule => rule.class === '*' ? [] : [rule.class]))]
    : declaredClasses(rt)
  const quick = owner && !rt.options.trust && !state.document
  let content = '<h2 id="policy-title">Agent policy</h2>'
  if (quick) content += '<p>Choose what agents may do. They wait until every answer is set.</p>'
  else {
    content += `<dl class="fields">${classes.map(cls => `<div${missing.includes(cls) ? ` data-policy-question="${cls}"` : ''}><dt>${escape(className(cls))}</dt><dd>${escape(missing.includes(cls) || !state.document ? 'Not answered' : displayedAnswer(state.document, cls, !!state.effectAdoption))}</dd></div>`).join('')}</dl>`
    if (missing.length) content += '<p>Agents wait on anything not answered.</p>'
  }
  if (current.policy.spend_caps === 'not_enforced') content += '<p class="notice" data-spend-caps="not-enforced">Paid AI spend caps are not enforced by this app. A saved cap does not limit provider charges.</p>'
  if (rt.options.trust) content += `<p>Managed in Business.${state.expires !== null ? ` Valid until ${time(state.expires)}.` : ''}</p>${policyWarning(waiting, 'Changing the policy in Business')}<a href="${escape(setupUrl(rt, state))}">Manage policy in Business</a>`
  else if (owner) {
    const draft = state.document ?? { schema: SCHEMA, catalogue: CATALOGUE, rules: [], reviewers: ['role:owner'], spend: { none: true } }
    if (quick) content += `<form action="/agents/api/policy" method="post" data-json-action data-create-policy data-method="PUT" novalidate>${classes.map(choice).join('')}${paidAI}<p><button type="submit">Save policy</button></p></form>`
    content += policyWarning(waiting, 'Saving the policy') + `<details data-policy-editor><summary>Edit policy document</summary><form action="/agents/api/policy" method="post" data-json-action data-method="PUT"><label for="policy-document">Policy document</label><p id="policy-help" class="meta">Each declared class needs an unscoped rule: autonomous, review, approval or blocked. Review rules need reviewers; approval rules need approvers and a wait such as P1D. For paid AI, set spend caps; they are not enforced here. Saving applies the policy at once.</p><textarea id="policy-document" name="document" rows="16" spellcheck="false" aria-describedby="policy-help" required>${pretty(draft)}</textarea><p class="meta">Example rules</p><pre>${pretty([
      { id: 'internal-work', class: 'standard', do: 'review' },
      { id: 'external-approval', class: 'external', do: 'approval', approver: ['role:owner'], wait: 'P1D' },
      { id: 'no-deletion', class: 'destructive', do: 'blocked' },
    ])}</pre><p><button type="submit">Save policy document</button></p></form></details>`
  }
  return `<section aria-labelledby="policy-title">${content}</section>`
}

function reviewFeed(rt: Runtime, items: Review[]): string {
  const visible = items.filter(item => item.state === 'open' || item.state === 'flagged')
  if (!visible.length) return ''
  return `<section aria-labelledby="reviews-title"><h2 id="reviews-title">To review</h2><ul class="stack">${visible.map(item => `<li data-review-id="${escape(item.id)}" data-review-state="${escape(item.state)}"><p class="row-title">${escape(actionName(rt, item.tool, uriOf(item.summary)))}${item.state === 'flagged' ? ' <span class="tag">Flagged</span>' : ''}</p><p class="meta">${escape(attribution(item))} · ${escape(item.classes.map(factsSentence).join('; '))}</p>${actionSummary(item.summary)}<div class="actions">${action(`/agents/api/reviews/${encodeURIComponent(item.id)}/reviewed`, 'Mark reviewed', 'data-review-action="reviewed"')}${action(`/agents/api/reviews/${encodeURIComponent(item.id)}/flag`, 'Flag', 'class="secondary" data-review-action="flag"')}${item.undo.available ? action(`/agents/api/reviews/${encodeURIComponent(item.id)}/undo`, 'Undo', 'class="secondary" data-review-action="undo"') : ''}</div></li>`).join('')}</ul></section>`
}

// An approval counts under the policy it was asked under. Items are newest first: one asked for again replaces the old one.
// Standing work, such as an alarm mail, asks again by itself.
function pendingApprovals(rt: Runtime, items: Approval[], state: PolicyState) {
  const pending = items.filter(item => item.state === 'pending'), standing = (item: Approval) => !!savedTool(rt, item.tool, { uri: '' })?.continuationItem
  const waiting = pending.filter(item => item.revision === state.revision)
  return {
    waiting, cancelled: waiting.filter(item => !standing(item)).length,
    voided: pending.filter(item => item.revision !== state.revision && !standing(item) &&!items.slice(0, items.indexOf(item)).some(later => later.tool === item.tool && later.summary_sha256 === item.summary_sha256)),
  }
}

function approvalFeed(rt: Runtime, { waiting, voided }: { waiting: Approval[]; voided: Approval[] }): string {
  const list = (items: Approval[]) => `<ul class="stack">${items.map(item => `<li><a class="row-title" href="/agents/approvals/${segment(item.id)}" data-approval-id="${escape(item.id)}">${escape(actionName(rt, item.tool, uriOf(item.summary)))}</a><p class="meta">${escape(attribution(item))} · expires ${time(item.expires_at)}</p>${actionSummary(item.summary)}</li>`).join('')}</ul>`
  return (waiting.length ? `<section aria-labelledby="approvals-title"><h2 id="approvals-title">Waiting for approval</h2>${list(waiting)}</section>` : '')
    + (voided.length ? `<section aria-labelledby="voided-title"><h2 id="voided-title">To be asked for again</h2><p>The policy changed after these requests, so approving them no longer runs them. Tell the agent to ask again for what you still want.</p>${list(voided)}</section>` : '')
}

function policyWarning(waiting: number, how: string): string {
  if (!waiting) return ''
  return `<p class="notice" data-waiting-approvals="${waiting}">${waiting === 1 ? '1 request is' : `${waiting} requests are`} waiting for approval. ${how} cancels ${waiting === 1 ? 'it: the agent must ask' : 'them: the agent must ask for each'} again.</p>`
}

function activity(rt: Runtime, rows: AuditRow[], imports: Map<string, ImportProgress>, url: URL, agents: Array<{ id: string; name: string }>, classes: readonly ClassId[]): string {
  const agent = url.searchParams.get('agent') ?? '', cls = url.searchParams.get('class') ?? ''
  const query = new URLSearchParams()
  if (agent) query.set('agent', agent)
  if (cls) query.set('class', cls)
  const filters = `<form method="get" action="/agents"><label for="audit-agent">Agent</label><select id="audit-agent" name="agent"><option value="">All agents</option>${agents.map(item => `<option value="${escape(item.id)}"${item.id === agent ? ' selected' : ''}>${escape(item.name)}</option>`).join('')}</select><label for="audit-class">Class</label><select id="audit-class" name="class"><option value="">All classes</option>${classes.map(item => `<option value="${escape(item)}"${item === cls ? ' selected' : ''}>${escape(className(item))}</option>`).join('')}</select><div class="actions"><button type="submit">Filter activity</button><a href="/agents/api/audit/export?${escape(query.toString())}">Export JSON</a><a href="/agents">Clear filters</a></div></form>`
  return `<section aria-labelledby="activity-title"><h2 id="activity-title">Recent activity</h2>${filters}${rows.length ? `<ul class="stack">${rows.map(row => {
    const name = escape(actionName(rt, row.tool, row.resource)), known = row.outcome === 'done' && row.approval ? imports.get(row.approval.id) : undefined
    return `<li data-audit-id="${escape(row.id)}" data-audit-agent="${escape(row.agent.id)}"><p class="row-title">${row.approval ? `<a href="/agents/approvals/${segment(row.approval.id)}">${name}</a>` : name}</p><p class="meta">${escape(row.tombstone ? 'Erased record' : row.agent.name)}${row.tombstone ? '' : ' for ' + escape(row.sponsor.name)} · ${escape(!known ? activityOutcome(row.decision, row.outcome, row.code) : row.tool === importApprovalTool ? known.status : 'Approved, step done')} · ${time(row.at)}</p></li>`
  }).join('')}</ul>` : empty('No agent activity yet.')}</section>`
}

function countTable(counts: Count[], since: number): string {
  const rows = counts.filter(row => row.count > 0)
  if (!rows.length) return ''
  return `<section aria-labelledby="week-title"><h2 id="week-title">This week</h2><p class="meta">Since ${time(since)}</p><table aria-labelledby="week-title"><thead><tr><th scope="col">Kind of action</th><th scope="col">Handled</th><th scope="col">Calls</th></tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${escape(className(row.class))}</th><td>${escape(decisionName(row.decision))}</td><td data-agents-count data-class="${escape(row.class)}" data-decision="${escape(row.decision)}">${row.count}</td></tr>`).join('')}</tbody></table></section>`
}

async function dashboard(rt: Runtime, request: Request, person: Person, sending?: SendingReader): Promise<Response> {
  const role = businessRole(rt.options.people, person), canAudit = role === 'owner' || role === 'editor'
  const today = Math.floor(rt.now() / 86400000), weekStart = (today - (new Date(rt.now()).getUTCDay() + 6) % 7) * 86400000
  const url = new URL(request.url), filter = auditFilter(url), reviewQuery = new URLSearchParams(url.searchParams)
  reviewQuery.set('after', url.searchParams.get('reviews_after') ?? '')
  const [state, approvalResponse, reviewResponse, counts, recent, agents] = await Promise.all([
    policyState(rt), approvalDoor(rt, request, person), reviewList(rt, new URL('/agents/api/reviews?' + reviewQuery, url), person),
    canAudit ? rt.options.db.prepare("SELECT c.value AS class,json_extract(a.row,'$.decision') AS decision,count(*) AS count FROM agent_door_audit a,json_each(a.classes) c WHERE a.at>=? AND a.at<=? AND " + filter.sql + " GROUP BY c.value,json_extract(a.row,'$.decision') ORDER BY c.value,decision")
      .bind(new Date(weekStart).toISOString(), new Date(rt.now()).toISOString(), ...filter.values).all<Count>() : null,
    canAudit ? rt.options.db.prepare('SELECT row FROM agent_door_audit a WHERE ' + filter.sql + ' ORDER BY sequence DESC LIMIT 20').bind(...filter.values).all<{ row: string }>() : null,
    canAudit ? rt.options.db.prepare("SELECT DISTINCT json_extract(row,'$.agent.id') id,json_extract(row,'$.agent.name') name FROM agent_door_audit WHERE json_extract(row,'$.tombstone') IS NULL ORDER BY name,id").all<{ id: string; name: string }>() : null,
  ])
  if (!approvalResponse.ok || !reviewResponse.ok) return shell(rt, 'Agents', '<h1>Agents</h1><p>Agent work could not load. Reload to try again.</p>', 503, true)
  const approvals = await approvalResponse.json() as { approvals: Approval[] }
  const reviews = await reviewResponse.json() as { reviews: Review[]; cursor: string | null }
  const paused = state.paused || state.localPaused, complete = publicState(rt, state).policy.complete
  const pending = pendingApprovals(rt, approvals.approvals, state), policy = canAudit ? setup(rt, state, role === 'owner', pending.cancelled) : ''
  const rules = sending ? await sending(rt, person, canAudit) : { urgent: false, html: '', pause: '' }
  let content = `<div class="heading"><div><h1>Agents</h1><p data-agents-state>${paused ? 'Agents are paused.' : 'Agents are on.'}</p>${state.paused ? '<p>Paused in Business.</p>' : ''}${rules.pause}</div>${role === 'owner' ? `<div class="actions">${action('/agents/api/pause', state.localPaused ? 'Resume agents' : 'Pause agents', 'data-agents-pause', `<input type="hidden" name="paused" value="${!state.localPaused}">`)}</div>` : ''}</div>`
  if (!complete) content += policy
  content += (rules.urgent ? rules.html : '') + approvalFeed(rt, pending) + reviewFeed(rt, reviews.reviews) || '<section aria-label="Waiting for you"><p>Nothing is waiting for you.</p></section>'
  if (reviews.cursor) {
    const next = new URLSearchParams(url.searchParams); next.set('reviews_after', reviews.cursor)
    content += `<p><a href="/agents?${escape(next.toString())}">Earlier reviews</a></p>`
  }
  if (!rules.urgent) content += rules.html
  const done = (recent?.results ?? []).map(record => JSON.parse(record.row) as AuditRow)
  const imports = await importProgress(rt, [...new Set(done.flatMap(row => row.outcome === 'done' && row.approval ? [row.approval.id] : []))], state.revision)
  if (recent) content += activity(rt, done, imports, url, agents?.results ?? [], [...new Set([...declaredClasses(rt), ...(state.document?.rules.flatMap(rule => rule.class === '*' ? [] : [rule.class]) ?? [])])])
  if (counts) content += countTable(counts.results, weekStart)
  if (complete) content += policy
  return shell(rt, 'Agents', content + zone, 200, true)
}

/** The rules agents saved, for one person. */
export type SendingReader = (rt: Runtime, person: Person, manages: boolean) => Promise<Sent>
export async function spoolAgentPage(rt: Runtime, request: Request, person: Person | null, sending?: SendingReader): Promise<Response> {
  const { pathname } = new URL(request.url), approval = /^\/agents\/approvals\/([0-9a-f-]{36})\/?$/.exec(pathname)?.[1]
  if (pathname === '/agents' && person?.active && request.method === 'GET') return dashboard(rt, request, person, sending)
  const response = await agentPage(rt, request, person)
  return approval && person?.active && request.method === 'GET' && response.ok ? importedPage(rt, response, approval) : response
}

/** A yes to an import is not the import. Its request says what is still to come, and when it has come. */
async function importedPage(rt: Runtime, response: Response, id: string): Promise<Response> {
  const known = (await importProgress(rt, [id], (await policyState(rt)).revision)).get(id)
  if (!known) return response
  const finished = known.state === 'completed' ? await importedAt(rt, id) : null
  const detail = `<p data-import-progress="${known.state}">${escape(known.detail)}${known.before ? ` ${time(known.before)}.` : ''}${finished ? ` The last step ran ${time(finished)}.` : ''}</p>`
  const page = (await response.text()).replace(/(<p class="state" data-approval-state="executed"[^>]*><strong>)[^<]*(<\/strong>.*?<\/p>)/s, (_all, open, close) => open + escape(known.status) + close + detail)
  return new Response(page, response)
}
