import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import { auditFailure, auditSuccess, errorSummary } from '../../../utils/audit'
import {
  ingestForwardedMessageToDedicatedMailbox,
  normalizeForwardedMessagePayload,
} from '../../../utils/agent-dedicated-forwarding'
import { createApiError } from '../../../utils/route-errors'

const SIGNATURE_HEADER = 'x-lumina-forward-signature'
const TIMESTAMP_HEADER = 'x-lumina-forward-timestamp'
const SIGNATURE_TOLERANCE_MS = 5 * 60 * 1000

export default defineEventHandler(async (event) => {
  const rawBody = await readRawBody(event)
  if (!rawBody) {
    throw createApiError(400, 'WEBHOOK_BODY_REQUIRED', '转发 webhook 请求体不能为空')
  }

  try {
    verifyWebhookSignature(event, rawBody)
  } catch (error) {
    await auditFailure(event, {
      actorType: 'system',
      action: 'email.agent_dedicated.forward_webhook.auth_failure',
      targetType: 'api',
      targetId: '/api/agent-dedicated/forwarded-messages/webhook',
      errorSummary: errorSummary(error),
      metadata: { reason: 'signature_verification_failed' },
    })
    throw error
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawBody)
  } catch {
    const error = createApiError(400, 'WEBHOOK_BODY_INVALID', '转发 webhook 请求体必须是 JSON')
    await auditFailure(event, {
      actorType: 'system',
      action: 'email.agent_dedicated.forward_webhook.failure',
      targetType: 'api',
      targetId: '/api/agent-dedicated/forwarded-messages/webhook',
      errorSummary: errorSummary(error),
      metadata: { reason: 'invalid_json' },
    })
    throw error
  }

  const payload = normalizeForwardedMessagePayload(parsed as Record<string, unknown>)

  try {
    const result = await ingestForwardedMessageToDedicatedMailbox(payload)

    await auditSuccess(event, {
      actorType: 'system',
      action: result.created ? 'email.agent_dedicated.forward_webhook' : 'email.agent_dedicated.forward_webhook.skipped',
      targetType: 'email',
      targetId: result.emailId,
      accountId: payload.targetAccountId,
      metadata: {
        targetAccountEmail: result.targetAccount.email,
        defaultAgentAppId: result.targetAccount.defaultAgentAppId,
        created: result.created,
        skipped: result.skipped,
        externalId: payload.externalId,
        sourceProvider: payload.sourceProvider,
        sourceMailbox: payload.sourceMailbox,
        originalRecipient: payload.originalRecipient,
        messageId: payload.messageId,
      },
    })

    return {
      ok: true,
      created: result.created,
      skipped: result.skipped,
      emailId: result.emailId,
      targetAccount: {
        id: result.targetAccount.id,
        email: result.targetAccount.email,
        defaultAgentAppId: result.targetAccount.defaultAgentAppId,
      },
    }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'system',
      action: 'email.agent_dedicated.forward_webhook',
      targetType: 'account',
      targetId: payload.targetAccountId,
      accountId: payload.targetAccountId,
      errorSummary: errorSummary(error),
      metadata: {
        externalId: payload.externalId,
        sourceProvider: payload.sourceProvider,
        sourceMailbox: payload.sourceMailbox,
        originalRecipient: payload.originalRecipient,
        messageId: payload.messageId,
      },
    })
    throw error
  }
})

function verifyWebhookSignature(event: H3Event, rawBody: string) {
  const secret = process.env.LUMINA_FORWARD_WEBHOOK_SECRET?.trim()
  if (!secret) {
    throw createApiError(503, 'FORWARD_WEBHOOK_NOT_CONFIGURED', '转发 webhook 未配置签名密钥')
  }
  if (secret.length < 24) {
    throw createApiError(503, 'FORWARD_WEBHOOK_SECRET_WEAK', '转发 webhook 签名密钥长度不足')
  }

  const timestamp = getHeader(event, TIMESTAMP_HEADER)
  const signature = normalizeSignature(getHeader(event, SIGNATURE_HEADER))
  if (!timestamp || !signature) {
    throw createApiError(401, 'FORWARD_WEBHOOK_SIGNATURE_REQUIRED', '转发 webhook 缺少签名')
  }

  const timestampMs = Number(timestamp)
  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > SIGNATURE_TOLERANCE_MS) {
    throw createApiError(401, 'FORWARD_WEBHOOK_TIMESTAMP_INVALID', '转发 webhook 时间戳无效或已过期')
  }

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex')
  if (!safeEqual(signature, expected)) {
    throw createApiError(401, 'FORWARD_WEBHOOK_SIGNATURE_INVALID', '转发 webhook 签名无效')
  }
}

function normalizeSignature(value: string | undefined) {
  if (!value) return null
  const normalized = value.trim()
  return normalized.startsWith('sha256=') ? normalized.slice('sha256='.length) : normalized
}

function safeEqual(received: string, expected: string) {
  if (!/^[a-f0-9]{64}$/i.test(received)) return false
  const receivedBuffer = Buffer.from(received, 'hex')
  const expectedBuffer = Buffer.from(expected, 'hex')
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer)
}
