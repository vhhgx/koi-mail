import type Koa from 'koa'
import { MCP_TOOLS_LOCAL } from './tool-registry.js'
import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { mcpAnalyzeMessage, mcpListMessages, mcpReadMessage, mcpReadThread } from './tools/messages.js'
import { mcpBatchMessages, mcpDeleteMessage, mcpMarkMessage } from './tools/actions.js'
import { mcpCreateDraft, mcpReplyMessage, mcpSendMessage } from './tools/compose.js'
import { mcpDownloadAttachment, mcpListAttachments } from './tools/attachments.js'
import { mcpListMailboxes } from './tools/mailboxes.js'
import { normalizeMcpArgs } from './arguments.js'
import { normalizeRequiredString } from '../compose/fields.js'
import { normalizeRpcId, rpcError, rpcErrorFromUnknown, rpcResult } from './rpc.js'
import { requireAgent } from '../agents/auth.js'
import { type AgentIdentity } from '../agents/types.js'

export async function handleKoaMcpJsonRpc(ctx: Koa.Context, request: Record<string, unknown>) {
  const id = normalizeRpcId(request.id)

  try {
    if (request.method === 'initialize') {
      return rpcResult(id, {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'koi-mail', version: '0.1.0' },
        capabilities: { tools: {} },
      })
    }

    if (request.method === 'tools/list') {
      await requireAgent(ctx)
      return rpcResult(id, { tools: MCP_TOOLS_LOCAL })
    }

    if (request.method === 'tools/call') {
      const agent = await requireAgent(ctx)
      const params = asRecord(request.params)
      const name = normalizeRequiredString(params.name, 'name', 120)
      const args = normalizeMcpArgs(params.arguments)
      const result = normalizeMcpToolResult(name, await callKoaMcpTool(ctx, agent, name, args))
      return rpcResult(id, {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      })
    }

    return rpcError(id, -32601, 'Method not found')
  } catch (error) {
    return rpcErrorFromUnknown(id, error)
  }
}

async function callKoaMcpTool(ctx: Koa.Context, agent: AgentIdentity, name: string, args: Record<string, unknown>) {
  if (name === 'list_mailboxes') return await mcpListMailboxes(ctx, agent)
  if (name === 'list_messages' || name === 'search_messages') return await mcpListMessages(ctx, agent, name, args)
  if (name === 'read_message') return await mcpReadMessage(ctx, agent, args)
  if (name === 'analyze_message') return await mcpAnalyzeMessage(ctx, agent, args)
  if (name === 'read_thread') return await mcpReadThread(ctx, agent, args)
  if (name === 'list_attachments') return await mcpListAttachments(ctx, agent, args)
  if (name === 'download_attachment') return await mcpDownloadAttachment(ctx, agent, args)
  if (name === 'create_draft') return await mcpCreateDraft(ctx, agent, args)
  if (name === 'send_message') return await mcpSendMessage(ctx, agent, args)
  if (name === 'reply_message') return await mcpReplyMessage(ctx, agent, args)
  if (name === 'mark_message' || name === 'archive_message') return await mcpMarkMessage(ctx, agent, name, args)
  if (name === 'delete_message') return await mcpDeleteMessage(ctx, agent, args)
  if (name === 'batch_messages') return await mcpBatchMessages(ctx, agent, args)
  throw createHttpError(400, `未知 MCP 工具：${name}`, 'MCP_TOOL_UNKNOWN', { name })
}

function normalizeMcpToolResult(toolName: string, result: unknown) {
  const payload = result && typeof result === 'object' && !Array.isArray(result)
    ? result as Record<string, unknown>
    : { value: result }
  const requiresConfirmation = payload.requiresConfirmation === true
  const ok = typeof payload.ok === 'boolean' ? payload.ok : !requiresConfirmation
  const status = requiresConfirmation ? 'requires_confirmation' : ok ? 'success' : 'failed'
  return {
    ok,
    status,
    tool: toolName,
    data: payload,
    ...payload,
  }
}
