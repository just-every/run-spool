import { error, json } from '../../modules/agent-door/errors.ts'
import { businessRole, matchingRefs } from '../../modules/agent-door/people.ts'
import { reviewView } from '../../modules/agent-door/reviews.ts'
import type { AgentDoorOptions, Person, Runtime } from '../../modules/agent-door/types.ts'
import { auditExport, auditPage } from './legacy-audit'

type ReviewRow = Parameters<typeof reviewView>[1] & { sequence: number }

export async function reviewList(rt: Runtime, url: URL, person: Person) {
  const after = Number(url.searchParams.get('after')) || Number.MAX_SAFE_INTEGER
  const agent = url.searchParams.get('agent') ?? '', cls = url.searchParams.get('class') ?? ''
  const { results } = await rt.options.db.prepare(`
    SELECT rowid AS sequence,* FROM agent_door_reviews WHERE rowid<?
    AND (?='' OR json_extract(saved,'$.principal.agent.id')=?)
    AND (?='' OR EXISTS(SELECT 1 FROM json_each(saved,'$.classes') c WHERE json_extract(c.value,'$.class')=?))
    ORDER BY rowid DESC LIMIT 200`).bind(after, agent, agent, cls, cls).all<ReviewRow>()
  const reviews = await Promise.all(results.map(async row => {
    const saved = JSON.parse(row.saved)
    const visible = saved.tombstone ? businessRole(rt.options.people, person)
      : (await matchingRefs(rt, person, saved.principal.person.id, saved.reviewers)).length
    return visible ? reviewView(rt, row) : null
  }))
  const cursor = results.length === 200 ? String(results.at(-1)!.sequence) : null
  const next = new URLSearchParams({ after: cursor ?? '', ...agent && { agent }, ...cls && { class: cls } })
  return json({ reviews: reviews.filter(row => row !== null), cursor }, 200, cursor ? { link: `</agents/api/reviews?${next}>; rel="next"` } : {})
}

/** The released person routes share Base's native session and reviewer visibility. */
export async function spoolAgentHistory(options: AgentDoorOptions, request: Request): Promise<Response | null> {
  const url = new URL(request.url)
  if (!['/agents/api/audit', '/agents/api/audit/export', '/agents/api/reviews'].includes(url.pathname)) return null
  if (request.headers.has('authorization')) return error('person_session_required', 403)
  const person = await options.people.session(request)
  if (!person?.active) return error('unauthenticated', 401)
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== options.origin) return error('origin_refused', 403)
  const rt: Runtime = { options, tools: options.tools, now: options.now ?? Date.now }
  if (url.pathname === '/agents/api/reviews') return request.method === 'GET' ? reviewList(rt, url, person) : error('method_not_allowed', 405)
  if (!businessRole(options.people, person) || request.method !== 'GET') return error('forbidden', 403)
  return url.pathname.endsWith('/export') ? auditExport(rt, url) : json(await auditPage(rt, url))
}
