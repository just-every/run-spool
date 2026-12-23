import { ToolRefusal } from './errors.ts'
import { readNativeApproval } from './effect-approval-read.ts'
import { said } from './explain.ts'
import type { PolicyState, Principal, Runtime, ToolDefinition } from './types.ts'
import { challenge, protocolVersion, rpcError, rpcResult, toolResult, type Rpc } from './wire.ts'

export const NATIVE_APPROVAL_READ_TOOL = 'native_approval.read'

export const nativeApprovalReadTool = {
  name: NATIVE_APPROVAL_READ_TOOL,
  title: 'Read native approval',
  description: 'Recover the approval for an original native call using its idempotency key.',
  inputSchema: {
    type: 'object', properties: { idempotency_key: { type: 'string', minLength: 1, maxLength: 200 } },
    required: ['idempotency_key'], additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}

function canUseNativeApprovalRead(rt: Runtime, request: Request, principal: Principal): boolean {
  const { grant } = principal, { trust } = rt.options, url = new URL(request.url)
  return !!trust && url.protocol === 'https:' && url.origin === rt.options.origin && url.origin === trust.appOrigin && url.pathname === '/mcp' &&
    principal.source === 'business' &&
    !!principal.consent && !!grant && grant.issuer === trust.issuer && grant.installation === trust.installationId &&
    grant.audience === trust.appOrigin + '/mcp' && grant.expires * 1000 > rt.now()
}

export function advertisesNativeApprovalRead(rt: Runtime, request: Request, state: PolicyState, principal: Principal, visible: readonly ToolDefinition[]): boolean {
  const { grant } = principal
  return !!state.effectAdoption && !!grant && grant.business === state.business && grant.seq === state.seq &&
    grant.revision === state.revision && grant.policyDigest === state.effectAdoption.document_sha256 &&
    visible.some(tool => principal.scopes.includes(tool.scope) && rt.options.nativeApprovalRead?.includes(tool.name)) &&
    canUseNativeApprovalRead(rt, request, principal)
}

/** The existing MCP door authenticates and admits the caller before this lookup. */
export async function callNativeApprovalRead(rt: Runtime, request: Request, rpc: Rpc, principal: Principal): Promise<Response> {
  if (!rt.options.nativeApprovalRead?.length) return rpcError(rpc.id, -32602, said(rt, 'tool_not_found', { name: NATIVE_APPROVAL_READ_TOOL }), 400)
  if (!canUseNativeApprovalRead(rt, request, principal)) return rpcError(rpc.id, -32001, said(rt, 'unauthenticated'), 401, challenge(rt))
  const args = rpc.params?.arguments
  const key = args && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).join() === 'idempotency_key'
    ? (args as { idempotency_key: unknown }).idempotency_key : undefined
  if (typeof key !== 'string' || !key.length || key.length > 200 || key.includes('\0')) {
    return rpcError(rpc.id, -32602, said(rt, 'invalid_arguments', { field: 'idempotency_key' }), 400)
  }
  try {
    const projection = await readNativeApproval(rt, { manager: principal.agent.id, key, principal })
    if (projection) return rpcResult(rpc, toolResult({ outcome: 'done', decision: null, result: projection }, null, protocolVersion(request, rpc), undefined))
  } catch (cause) {
    if (!(cause instanceof ToolRefusal)) return rpcError(rpc.id, -32603, said(rt, 'native_approval_unavailable'), 503)
  }
  return rpcError(rpc.id, -32000, said(rt, 'native_approval_unavailable'), 404)
}
