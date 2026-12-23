import { digest } from './execution.ts'
import type { Principal, ResourceContext, ResourceDefinition, Runtime, ToolContext, ToolDefinition } from './types.ts'
import { templateMatches } from './registry.ts'
import { refused } from './answers.ts'
import { ToolRefusal } from './errors.ts'
import { policyState } from './policy-store.ts'

const resourceContext = (ctx: ToolContext): ResourceContext => ({ person: ctx.person, agent: ctx.agent, scopes: [...ctx.scopes], clientId: ctx.clientId, db: ctx.db,
  grant: ctx.grant, consent: ctx.consent, operationId: ctx.operationId, idempotencyKey: ctx.idempotencyKey, continuationItemId: ctx.continuationItemId })
const projection = (record: NonNullable<Awaited<ReturnType<ResourceDefinition['read']>>>) => {
  // Retain the served text before a classifier can mutate the record.
  const text = record.text ?? JSON.stringify(record.json)
  return { text, untrusted: !!record.untrusted }
}

export const resourceAdmissionScope = (resource: ResourceDefinition, effects: boolean) =>
  resource.scope ?? (effects ? resource.localDiscoveryScope : undefined)

/** A resource read uses the same admission, decision and execution as a tool. Its classification reads the record,
 * and its execution serves that same read: the record classified is the record served, and it is read once. A call
 * executed later (after an approval wait) is classified, and so read, again first. */
export function resourceTool(rt: Runtime, uri: string, principal?: Pick<Principal, 'source'>): ToolDefinition | undefined {
  const resource = rt.options.resources?.find(resource => templateMatches(resource.uriTemplate, uri))
  if (!resource || principal && resource.effectSurface && !resource.scope && principal.source !== 'local') return undefined
  let classified: ReturnType<typeof projection> | undefined
  const consentFence = async (ctx: ToolContext) => {
    if (ctx.consent && (await policyState(rt)).revoked.consents.includes(ctx.consent)) throw refused('consent_revoked')
  }
  const tool: ToolDefinition = {
    name: 'resources/read', title: resource.name, description: resource.description ?? resource.name,
    scope: resourceAdmissionScope(resource, !!resource.effectSurface) ?? '', readOnly: true, classes: resource.classes, clauses: [],
    inputSchema: { type: 'object', properties: { uri: { type: 'string' } }, required: ['uri'], additionalProperties: false },
    outputSchema: { type: 'object', properties: { contents: { type: 'array', items: { type: 'object' } } }, required: ['contents'], additionalProperties: false },
    async classify(_args, ctx) {
      classified = undefined
      let record: Awaited<ReturnType<typeof resource.read>>
      try { record = await resource.read(uri, resourceContext(ctx)) } catch { record = null }
      if (!record) throw refused('resource_unavailable')
      classified = projection(record)
      try { return await resource.classify(record, resourceContext(ctx)) }
      catch (cause) { if (cause instanceof ToolRefusal) cause.untrusted ??= classified.untrusted; throw cause }
    },
    async run(_args, ctx) {
      const current = classified
      classified = undefined
      if (current === undefined) throw refused('resource_unavailable')
      await consentFence(ctx)
      return { result: { contents: [{ uri, mimeType: resource.mimeType ?? 'application/json', text: current.text,
        ...(current.untrusted ? { _meta: { 'com.runeditrun/untrusted': true } } : {}) }] } }
    },
  }
  if (resource.effectSurface) {
    const surfaceId = resource.effectSurface
    tool.effectPolicy = {
      surfaces: [surfaceId],
      async prepare() {
        if (classified === undefined) throw refused('resource_unavailable')
        return { surfaceId, surface: 'business-tool', operation: 'ordinary', complete: true,
          effects: [{ kind: 'internal' }], evidence: { uri, content_sha256: await digest(classified) } }
      },
      async execute(args, ctx, fence) {
        const result = await tool.run(args, ctx)
        if (!await rt.options.db.prepare('SELECT 1 WHERE ' + fence.sql).bind(...fence.values).first()) throw refused('resource_unavailable')
        return result
      },
    }
  }
  return tool
}
export const savedTool = (rt: Runtime, name: string, args: Record<string, unknown>, principal?: Pick<Principal, 'source'>) =>
  name === 'resources/read' ? resourceTool(rt, String(args.uri), principal) : rt.tools.find(tool => tool.name === name)
