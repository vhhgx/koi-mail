import type Koa from 'koa'
import { createHash } from 'node:crypto'
import { createHttpError } from '../shared/errors.js'
import { prisma } from '../../../../server/utils/prisma.js'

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

  const authorization = ctx.get('authorization')
  const actorScopeHash = createHash('sha256').update(authorization || 'anonymous').digest('hex')
  const id = createHash('sha256').update(`${actorScopeHash}\n${method}\n${ctx.path}\n${key}`).digest('hex')
  const requestValue = ctx.path === '/api/mcp' && ctx.request.body && typeof ctx.request.body === 'object'
    ? { ...(ctx.request.body as Record<string, unknown>), id: undefined }
    : ctx.request.body
  const requestHash = createHash('sha256')
    .update(stableJsonStringify({ body: requestValue ?? null, contentType: ctx.get('content-type'), contentLength: ctx.get('content-length') }))
    .digest('hex')

  await prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lte: new Date() } } }).catch(() => undefined)
  let record = await prisma.idempotencyRecord.findUnique({ where: { id } })
  if (record && record.requestHash !== requestHash) {
    throw createHttpError(409, '同一个 Idempotency-Key 不能用于不同请求', 'IDEMPOTENCY_KEY_REUSED')
  }
  if (record?.status === 'completed' && record.responseJson && record.responseStatus) {
    ctx.status = record.responseStatus
    ctx.set('x-idempotent-replay', 'true')
    const replay = JSON.parse(record.responseJson)
    if (ctx.path === '/api/mcp' && replay && typeof replay === 'object') {
      replay.id = (ctx.request.body as Record<string, unknown> | undefined)?.id ?? replay.id
    }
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
    if (ctx.status < 500 && ctx.body !== undefined) {
      const responseJson = JSON.stringify(ctx.body)
      if (Buffer.byteLength(responseJson) <= 1024 * 1024) {
        await prisma.idempotencyRecord.update({
          where: { id: record.id },
          data: { status: 'completed', responseStatus: ctx.status, responseJson },
        })
      } else {
        await prisma.idempotencyRecord.delete({ where: { id: record.id } })
      }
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
