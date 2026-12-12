import type Router from '@koa/router'
import {
  assertForwardWebhookNotReplayed,
  getRawRequestBody,
  verifyForwardWebhookSignature,
} from './forwarding-signature.js'
import {
  ingestForwardedMessageToDedicatedMailbox,
  normalizeForwardedMessagePayload,
} from '../../../../../server/utils/agent-dedicated-forwarding.js'
import { asRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAgentsForwarding(router: Router) {
  router.post('/api/agent-dedicated/forwarded-messages', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeForwardedMessagePayload(asRecord(ctx.request.body))
    await requireAccountPermission(ctx, payload.targetAccountId, 'canWrite')

    try {
      const result = await ingestForwardedMessageToDedicatedMailbox(payload)
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: result.created ? 'email.agent_dedicated.forward_ingest' : 'email.agent_dedicated.forward_ingest.skipped',
        targetType: 'email',
        targetId: result.emailId,
        accountId: payload.targetAccountId,
        metadata: buildForwardedMessageAuditMetadata(payload, result),
      })
      ctx.body = serializeForwardedMessageIngestResult(result)
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'email.agent_dedicated.forward_ingest',
        targetType: 'account',
        targetId: payload.targetAccountId,
        accountId: payload.targetAccountId,
        status: 'failure',
        errorSummary: getUnknownErrorMessage(error),
        metadata: buildForwardedMessageFailureMetadata(payload),
      })
      throw error
    }
  })

  router.post('/api/agent-dedicated/forwarded-messages/webhook', async (ctx) => {
    const rawBody = getRawRequestBody(ctx)
    if (!rawBody) {
      throw createHttpError(400, '转发 webhook 请求体不能为空', 'WEBHOOK_BODY_REQUIRED')
    }

    try {
      verifyForwardWebhookSignature(ctx, rawBody)
      await assertForwardWebhookNotReplayed(ctx, rawBody)
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'system',
        action: 'email.agent_dedicated.forward_webhook.auth_failure',
        targetType: 'api',
        targetId: '/api/agent-dedicated/forwarded-messages/webhook',
        status: 'failure',
        errorSummary: getUnknownErrorMessage(error),
        metadata: { reason: 'signature_verification_failed' },
      })
      throw error
    }

    const payload = normalizeForwardedMessagePayload(asRecord(ctx.request.body))
    try {
      const result = await ingestForwardedMessageToDedicatedMailbox(payload)
      await writeAuditLog(ctx, {
        actorType: 'system',
        action: result.created ? 'email.agent_dedicated.forward_webhook' : 'email.agent_dedicated.forward_webhook.skipped',
        targetType: 'email',
        targetId: result.emailId,
        accountId: payload.targetAccountId,
        metadata: buildForwardedMessageAuditMetadata(payload, result),
      })
      ctx.body = serializeForwardedMessageIngestResult(result)
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'system',
        action: 'email.agent_dedicated.forward_webhook',
        targetType: 'account',
        targetId: payload.targetAccountId,
        accountId: payload.targetAccountId,
        status: 'failure',
        errorSummary: getUnknownErrorMessage(error),
        metadata: buildForwardedMessageFailureMetadata(payload),
      })
      throw error
    }
  })
}

function serializeForwardedMessageIngestResult(result: {
  created: boolean
  skipped: boolean
  emailId: string
  targetAccount: { id: string, email: string, defaultAgentAppId: string | null }
}) {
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
}

function buildForwardedMessageAuditMetadata(payload: ReturnType<typeof normalizeForwardedMessagePayload>, result: {
  created: boolean
  skipped: boolean
  targetAccount: { email: string, defaultAgentAppId: string | null }
}) {
  return {
    targetAccountEmail: result.targetAccount.email,
    defaultAgentAppId: result.targetAccount.defaultAgentAppId,
    created: result.created,
    skipped: result.skipped,
    ...buildForwardedMessageFailureMetadata(payload),
  }
}

function buildForwardedMessageFailureMetadata(payload: ReturnType<typeof normalizeForwardedMessagePayload>) {
  return {
    externalId: payload.externalId,
    sourceProvider: payload.sourceProvider,
    sourceMailbox: payload.sourceMailbox,
    originalRecipient: payload.originalRecipient,
    messageId: payload.messageId,
  }
}
