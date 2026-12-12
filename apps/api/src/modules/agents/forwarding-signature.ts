import type Koa from 'koa'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { createHttpError, isPrismaErrorCode } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'

const FORWARD_SIGNATURE_HEADER = 'x-koi-forward-signature'

const FORWARD_TIMESTAMP_HEADER = 'x-koi-forward-timestamp'

const FORWARD_SIGNATURE_TOLERANCE_MS = 5 * 60 * 1000

export function getRawRequestBody(ctx: Koa.Context) {
  const rawBody = (ctx.request as Koa.Request & { rawBody?: unknown }).rawBody
  if (typeof rawBody === 'string') return rawBody
  return ''
}

export function verifyForwardWebhookSignature(ctx: Koa.Context, rawBody: string) {
  const secret = process.env.KOI_FORWARD_WEBHOOK_SECRET?.trim()
  if (!secret) {
    throw createHttpError(503, '转发 webhook 未配置签名密钥', 'FORWARD_WEBHOOK_NOT_CONFIGURED')
  }
  if (secret.length < 24) {
    throw createHttpError(503, '转发 webhook 签名密钥长度不足', 'FORWARD_WEBHOOK_SECRET_WEAK')
  }

  const timestamp = ctx.get(FORWARD_TIMESTAMP_HEADER)
  const signature = normalizeForwardSignature(ctx.get(FORWARD_SIGNATURE_HEADER))
  if (!timestamp || !signature) {
    throw createHttpError(401, '转发 webhook 缺少签名', 'FORWARD_WEBHOOK_SIGNATURE_REQUIRED')
  }

  const timestampMs = Number(timestamp)
  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > FORWARD_SIGNATURE_TOLERANCE_MS) {
    throw createHttpError(401, '转发 webhook 时间戳无效或已过期', 'FORWARD_WEBHOOK_TIMESTAMP_INVALID')
  }

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex')
  if (!safeHexEqual(signature, expected)) {
    throw createHttpError(401, '转发 webhook 签名无效', 'FORWARD_WEBHOOK_SIGNATURE_INVALID')
  }
}

export async function assertForwardWebhookNotReplayed(ctx: Koa.Context, rawBody: string) {
  const signature = ctx.get(FORWARD_SIGNATURE_HEADER)
  const timestamp = ctx.get(FORWARD_TIMESTAMP_HEADER)
  const fingerprint = createHash('sha256').update(`${timestamp}\n${signature}`).digest('hex')
  const now = new Date()
  await prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lte: now } } }).catch(() => undefined)
  try {
    await prisma.idempotencyRecord.create({
      data: {
        id: `forward-webhook:${fingerprint}`,
        actorScopeHash: createHash('sha256').update('forward-webhook').digest('hex'),
        key: fingerprint,
        method: 'POST',
        path: '/api/agent-dedicated/forwarded-messages/webhook',
        requestHash: createHash('sha256').update(rawBody).digest('hex'),
        status: 'completed',
        expiresAt: new Date(now.getTime() + FORWARD_SIGNATURE_TOLERANCE_MS),
      },
    })
  } catch (error) {
    if (isPrismaErrorCode(error, 'P2002')) {
      throw createHttpError(409, '转发 webhook 请求已处理', 'FORWARD_WEBHOOK_REPLAYED')
    }
    throw error
  }
}

function normalizeForwardSignature(value: string) {
  if (!value) return null
  const normalized = value.trim()
  return normalized.startsWith('sha256=') ? normalized.slice('sha256='.length) : normalized
}

function safeHexEqual(received: string, expected: string) {
  if (!/^[a-f0-9]{64}$/i.test(received)) return false
  const receivedBuffer = Buffer.from(received, 'hex')
  const expectedBuffer = Buffer.from(expected, 'hex')
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer)
}
