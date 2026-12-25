import type Koa from 'koa'
import { createHash } from 'node:crypto'
import { createHttpError } from '../shared/errors.js'
import { normalizeOptionalId } from '../shared/request.js'
import { requireAgent } from '../modules/agents/auth.js'
import { assertAgentAccountPermissionLocal, requireAgentEmailPermissionForAgent } from '../modules/agents/permissions.js'
import { normalizeBatchEmailIds } from '../modules/emails/batch-actions.js'
import { normalizeRpcId, rpcErrorFromUnknown } from '../modules/mcp/rpc.js'
import { prisma } from '../../../../server/utils/prisma.js'

type ReplayTarget =
  | { kind: 'compose', replyTo?: string }
  | { kind: 'upload', accountId: unknown }
  | { kind: 'message', id: string, write: boolean, remove: boolean }
  | { kind: 'batch', ids: unknown, remove: boolean }

// Only opt writes into replay when we know how to recheck their resource permissions.
function replayTarget(ctx: Koa.Context): ReplayTarget | undefined {
  const body = ctx.request.body as Record<string, unknown> | undefined
  if (ctx.path === '/api/mcp') {
    if (body?.method !== 'tools/call') return
    const params = body.params as Record<string, unknown> | undefined
    const name = typeof params?.name === 'string' ? params.name.trim() : ''
    const args = params?.arguments as Record<string, unknown> | undefined
    if (name === 'create_draft' || name === 'send_message') return { kind: 'compose' }
    if (name === 'reply_message' && typeof args?.emailId === 'string') {
      return { kind: 'compose', replyTo: args.emailId.trim() }
    }
    if (name === 'batch_messages') return { kind: 'batch', ids: args?.ids, remove: args?.action === 'delete' }
    if (name === 'mark_message' || name === 'archive_message' || name === 'delete_message') {
      if (typeof args?.id !== 'string') return
      return {
        kind: 'message', id: args.id.trim(),
        write: name !== 'delete_message',
        remove: name === 'delete_message' || (name === 'mark_message' && args?.isDeleted === true),
      }
    }
    return
  }

  const path = ctx.path.replace(/\/$/, '')
  if (ctx.method === 'POST') {
    if (path === '/api/agent/drafts' || path === '/api/agent/send') return { kind: 'compose' }
    if (path === '/api/agent/attachments/upload') return { kind: 'upload', accountId: body?.accountId }
    if (path === '/api/agent/messages/batch') return { kind: 'batch', ids: body?.ids, remove: body?.action === 'delete' }
    const reply = path.match(/^\/api\/agent\/messages\/([^/]+)\/reply$/)
    if (reply) return { kind: 'compose', replyTo: decodeURIComponent(reply[1]) }
  }
  const message = path.match(/^\/api\/agent\/messages\/([^/]+)$/)
  if (message && (ctx.method === 'PATCH' || ctx.method === 'DELETE')) {
    return {
      kind: 'message', id: decodeURIComponent(message[1]),
      write: ctx.method === 'PATCH', remove: ctx.method === 'DELETE' || body?.isDeleted === true,
    }
  }
}

function originalSender(replay: Record<string, unknown>, isMcp: boolean) {
  // The default sender may have changed. Check the mailbox used by the original write.
  let payload = replay
  if (isMcp) {
    const result = replay.result as { content?: { text?: string }[] } | undefined
    const text = result?.content?.[0]?.text
    if (!text) return
    payload = JSON.parse(text)
  }
  const resolution = payload?.accountResolution as { accountId?: unknown } | undefined
  return resolution?.accountId
}

async function authorizeReplay(ctx: Koa.Context, target: ReplayTarget, replay: Record<string, unknown>) {
  const agent = await requireAgent(ctx)
  if (target.kind === 'compose' || target.kind === 'upload') {
    if (target.kind === 'compose' && target.replyTo !== undefined) {
      await requireAgentEmailPermissionForAgent(ctx, agent, target.replyTo, 'canRead')
    }
    const accountId = target.kind === 'upload'
      ? normalizeOptionalId(target.accountId, 'accountId')
      : originalSender(replay, ctx.path === '/api/mcp')
    if (!accountId || typeof accountId !== 'string') throw createHttpError(403, '无法验证原邮箱权限', 'AGENT_MAILBOX_PERMISSION_REQUIRED')
    await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canSend')
    return
  }

  if (target.kind === 'message') {
    const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, target.id, target.write ? 'canWrite' : 'canDelete')
    if (target.write && target.remove) await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canDelete')
    return
  }

  // A completed delete can leave the batch soft-deleted.
  const ids = normalizeBatchEmailIds(target.ids)
  const emails = await prisma.email.findMany({ where: { id: { in: ids } }, select: { accountId: true } })
  if (emails.length !== ids.length || new Set(emails.map(email => email.accountId)).size !== 1) {
    throw createHttpError(403, '无法验证原邮箱权限', 'AGENT_MAILBOX_PERMISSION_REQUIRED')
  }
  await assertAgentAccountPermissionLocal(ctx, agent, emails[0].accountId, 'canWrite')
  if (target.remove) await assertAgentAccountPermissionLocal(ctx, agent, emails[0].accountId, 'canDelete')
}

export async function agentIdempotencyMiddleware(ctx: Koa.Context, next: Koa.Next) {
  const method = ctx.method.toUpperCase()
  const isAgentWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
    && (ctx.path.startsWith('/api/agent/') || ctx.path === '/api/mcp')
  const key = ctx.get('idempotency-key').trim()
  if (!isAgentWrite || !key) {
    await next()
    return
  }
  if (!/^[A-Za-z0-9._:-]{8,200}$/.test(key)) {
    throw createHttpError(400, 'Idempotency-Key 必须是 8-200 位字母、数字或 ._:-', 'IDEMPOTENCY_KEY_INVALID')
  }
  const target = replayTarget(ctx)
  if (!target) {
    await next()
    return
  }

  const authorization = ctx.get('authorization')
  const actorScopeHash = createHash('sha256').update(authorization || 'anonymous').digest('hex')
  const id = createHash('sha256').update(`${actorScopeHash}\n${method}\n${ctx.path}\n${key}`).digest('hex')
  // MCP retries can change the RPC id and JSON formatting without changing the tool call.
  const requestValue = ctx.path === '/api/mcp'
    ? { body: { ...(ctx.request.body as Record<string, unknown>), id: undefined } }
    : { body: ctx.request.body ?? null, contentType: ctx.get('content-type'), contentLength: ctx.get('content-length') }
  const requestHash = createHash('sha256')
    .update(stableJsonStringify(requestValue))
    .digest('hex')

  await prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lte: new Date() } } }).catch(() => undefined)
  let record = await prisma.idempotencyRecord.findUnique({ where: { id } })
  if (record && record.requestHash !== requestHash) {
    throw createHttpError(409, '同一个 Idempotency-Key 不能用于不同请求', 'IDEMPOTENCY_KEY_REUSED')
  }
  if (record?.status === 'completed' && record.responseJson && record.responseStatus) {
    const replay = JSON.parse(record.responseJson)
    const rpcId = normalizeRpcId((ctx.request.body as Record<string, unknown> | undefined)?.id)
    try {
      await authorizeReplay(ctx, target, replay)
    } catch (error) {
      if (ctx.path !== '/api/mcp') throw error
      ctx.body = rpcErrorFromUnknown(rpcId, error)
      return
    }
    ctx.status = record.responseStatus
    ctx.set('x-idempotent-replay', 'true')
    if (ctx.path === '/api/mcp') replay.id = rpcId
    ctx.body = replay
    return
  }
  if (record?.status === 'processing') {
    throw createHttpError(409, '相同请求正在处理中，请稍后使用同一 Idempotency-Key 重试', 'IDEMPOTENCY_REQUEST_IN_PROGRESS')
  }

  try {
    record = await prisma.idempotencyRecord.create({
      data: {
        id,
        actorScopeHash,
        key,
        method,
        path: ctx.path,
        requestHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    })
  } catch {
    throw createHttpError(409, '相同请求正在处理中，请稍后使用同一 Idempotency-Key 重试', 'IDEMPOTENCY_REQUEST_IN_PROGRESS')
  }

  try {
    await next()
    const success = ctx.status >= 200 && ctx.status < 300 && ctx.body != null
      && (ctx.path !== '/api/mcp' || (typeof ctx.body === 'object' && 'result' in ctx.body))
    const responseJson = success ? JSON.stringify(ctx.body) : undefined
    if (responseJson && Buffer.byteLength(responseJson) <= 1024 * 1024) {
      await prisma.idempotencyRecord.update({
        where: { id: record.id },
        data: { status: 'completed', responseStatus: ctx.status, responseJson },
      })
    } else {
      await prisma.idempotencyRecord.delete({ where: { id: record.id } })
    }
  } catch (error) {
    await prisma.idempotencyRecord.delete({ where: { id: record.id } }).catch(() => undefined)
    throw error
  }
}

function stableJsonStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJsonStringify).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => typeof item !== 'undefined')
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJsonStringify(item)}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}
