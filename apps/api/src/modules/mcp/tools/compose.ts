import type Koa from 'koa'
import { executeConfirmedMessage, loadReplySource, replyAgentMessage, sendAgentMessage } from '../../agents/delivery.js'
import { createAgentDraft } from '../../agents/drafts.js'
import { requireAgentEmailPermissionForAgent } from '../../agents/permissions.js'
import type { AgentIdentity } from '../../agents/types.js'
import { normalizeRequiredString } from '../../compose/fields.js'
import { normalizeMcpOptionalString } from '../arguments.js'
import { buildMcpConfirmationRequiredResponse } from '../confirmation.js'

export function mcpCreateDraft(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  return createAgentDraft(ctx, agent, args, 'mcp')
}

function mcpSendResponse(ctx: Koa.Context, result: Awaited<ReturnType<typeof sendAgentMessage>>) {
  if (!('operation' in result)) return result
  return { ...buildMcpConfirmationRequiredResponse(ctx, result.operation), accountResolution: result.accountResolution }
}

export async function mcpSendMessage(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const operationId = normalizeMcpOptionalString(args.operationId, 120)
  const delivery = { ctx, agent, channel: 'mcp' as const }
  if (operationId) return executeConfirmedMessage(delivery, operationId)
  return mcpSendResponse(ctx, await sendAgentMessage(delivery, args))
}

export async function mcpReplyMessage(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const emailId = normalizeRequiredString(args.emailId, 'emailId', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, emailId, 'canRead')
  const source = await loadReplySource(emailId)
  const operationId = normalizeMcpOptionalString(args.operationId, 120)
  const delivery = { ctx, agent, channel: 'mcp' as const, source: { ...source, accountId } }
  if (operationId) return executeConfirmedMessage(delivery, operationId)
  const result = await replyAgentMessage(delivery, args, normalizeMcpOptionalString(args.accountId, 80), () => ({
    to: normalizeMcpOptionalString(args.to, 4000),
    subject: normalizeMcpOptionalString(args.subject, 255),
  }))
  return mcpSendResponse(ctx, result)
}
