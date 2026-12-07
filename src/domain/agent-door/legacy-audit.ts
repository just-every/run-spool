import { decidePolicy, usageToday, type AuditRow, type Evidence } from '../../modules/agent-door/audit.ts'
import { restrictDecision } from '../../modules/agent-door/company-policy.ts'
import { canonical } from '../../modules/agent-door/policy/document.ts'
import type { Runtime } from '../../modules/agent-door/types.ts'

/** Apply selectors before the page bound so sparse matches cannot truncate history. */
export function auditFilter(url: URL) {
  const agent = url.searchParams.get('agent') ?? '', cls = url.searchParams.get('class') ?? ''
  return { sql: `(?='' OR a.agent=?) AND (?='' OR EXISTS(SELECT 1 FROM json_each(a.classes) c WHERE c.value=?))`, values: [agent, agent, cls, cls] }
}
export async function auditPage(rt: Runtime, url: URL, highWater = Number.MAX_SAFE_INTEGER) {
  const filter = auditFilter(url)
  const rows = (await rt.options.db.prepare(`SELECT a.sequence,a.row,a.evidence,p.approvals,r.marked_by
    FROM agent_door_audit a
    LEFT JOIN agent_door_approvals p ON p.id=json_extract(a.row,'$.approval.id')
    LEFT JOIN agent_door_reviews r ON r.id=json_extract(a.row,'$.review.id')
    WHERE a.sequence>? AND a.sequence<=? AND ${filter.sql} ORDER BY a.sequence LIMIT 200`)
    .bind(Number(url.searchParams.get('after')) || 0, highWater, ...filter.values)
    .all<{ sequence: number; row: string; evidence: string | null; approvals: string | null; marked_by: string | null }>()).results
  let differs = 0
  const visible = []
  for (const record of rows) {
    const row: AuditRow = { ...JSON.parse(record.row), sequence: record.sequence }
    if (url.searchParams.get('agent') && row.agent.id !== url.searchParams.get('agent')) continue
    if (url.searchParams.get('class') && !row.classes.some(item => item.class === url.searchParams.get('class'))) continue
    if (record.evidence) {
      const evidence: Evidence = JSON.parse(record.evidence)
      const result = decidePolicy(rt, { document: evidence.document, revision: row.revision, call: { specialist: row.agent.specialist ?? null, agent: row.agent.id, classes: evidence.classes }, usageToday: usageToday(evidence.usage) }, evidence.seed ?? rt.options.seed)
      const effective = restrictDecision(result, evidence.company_policy)
      if (canonical(row.company_policy ?? null) !== canonical(evidence.company_policy ?? null) || effective.result !== row.decision || effective.result !== evidence.result || JSON.stringify(result.classes) !== JSON.stringify(evidence.rules) || JSON.stringify(result.classes) !== JSON.stringify(row.rules)) differs++
    }
    // Native project erasure may remove private custody after retaining named decisions.
    if (row.approval && record.approvals) row.approval.by = [...new Set((JSON.parse(record.approvals) as Array<{ person: string }>).map(item => item.person))]
    if (row.review) row.review.by = record.marked_by
    visible.push(row)
  }
  return { rows: visible, cursor: rows.length ? String(rows.at(-1)!.sequence) : url.searchParams.get('after') ?? null, differs_from_policy: differs }
}

/** A bounded-memory export of every visible field, fixed to the initial chronology. */
export async function auditExport(rt: Runtime, url: URL): Promise<Response> {
  const highWater = (await rt.options.db.prepare('SELECT coalesce(max(sequence),0) n FROM agent_door_audit').first<{ n: number }>())!.n
  const cursor = new URL(url)
  cursor.searchParams.delete('after')
  const encoder = new TextEncoder()
  let first = true
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const page = await auditPage(rt, cursor, highWater)
        if (!page.rows.length) { controller.enqueue(encoder.encode(first ? '[]\n' : ']\n')); controller.close(); return }
        controller.enqueue(encoder.encode((first ? '[' : ',') + page.rows.map(row => JSON.stringify(row)).join(',')))
        first = false
        cursor.searchParams.set('after', page.cursor!)
      } catch (cause) { controller.error(cause) }
    },
  })
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="spool-agent-audit.json"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
}
