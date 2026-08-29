import { auditAgentSuccess, requireAgent, resolveAgentAccountForAction } from '../../utils/agent-auth'
import { auditFailure, errorSummary } from '../../utils/audit'
import { assertOutgoingAttachmentLimits, getOutgoingAttachmentsByIds, normalizeAttachmentIds, summarizeOutgoingAttachments } from '../../utils/attachments'
import { assertWritableAccount } from '../../utils/message-list-validation'
import { normalizeAgentSendPayload, normalizeSendPayload } from '../../utils/message-validation'
import { prisma } from '../../utils/prisma'
import { sendMail } from '../../utils/real-mail'
import { getConfirmedOutgoingMessageOperation, markOutgoingMessageOperationExecuted, markOutgoingMessageOperationFailed } from '../../utils/agent-send-confirmation'
import { getCachedSystemSettings } from '../../utils/system-settings'
import { findNewRecipientDomains } from '../../utils/recipient-risk'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const body = await readBody(event)
  const operationId = typeof body?.operationId === 'string' && body.operationId.trim() ? body.operationId.trim() : null

  if (operationId) {
    const confirmed = await getConfirmedOutgoingMessageOperation(operationId, agent, 'send_message')
    if (!confirmed) {
      throw new Error('unreachable')
    }
    const payload = confirmed.payload
    await assertWritableAccount(payload.accountId)
    try {
      const result = await sendMail(payload)
      await markOutgoingMessageOperationExecuted(operationId)
      await auditAgentSuccess(event, agent, {
        action: 'agent.send.success',
        targetType: 'agentOperation',
        targetId: operationId,
        accountId: payload.accountId,
        metadata: {
          confirmationStatus: 'confirmed',
          to: payload.to,
          subject: payload.subject,
          fromName: payload.fromName ?? null,
          bodyType: getBodyType(payload),
          ...summarizeOutgoingAttachments(payload.attachments),
          sendResult: {
            ok: result.ok,
            messageId: result.messageId,
            remoteAppend: result.remoteAppend,
          },
        },
      })
      return { ok: true, result, operationId, accountResolution: { accountId: payload.accountId, inferred: true, reason: 'confirmed_operation' } }
    } catch (error) {
      await markOutgoingMessageOperationFailed(operationId, errorSummary(error))
      await auditFailure(event, {
        actorType: 'agent',
        actorId: agent.id,
        actorEmail: agent.name,
        action: 'agent.send.failure',
        targetType: 'agentOperation',
        targetId: operationId,
        accountId: payload.accountId,
        errorSummary: errorSummary(error),
        metadata: {
          agentAppId: agent.id,
          credentialId: agent.credentialId,
          confirmationStatus: 'confirmed',
          to: payload.to,
          subject: payload.subject,
          fromName: payload.fromName ?? null,
          bodyType: getBodyType(payload),
          ...summarizeOutgoingAttachments(payload.attachments),
        },
      })
      throw error
    }
  }

  const input = normalizeAgentSendPayload(body)
  const accountResolution = await resolveAgentAccountForAction(event, agent, input.accountId, 'canSend')
  const payload = normalizeSendPayload({ ...input, accountId: accountResolution.accountId })
  await assertWritableAccount(accountResolution.accountId)
  const uploadedAttachmentIds = normalizeAttachmentIds(body?.draftAttachmentIds ?? [])
  if (uploadedAttachmentIds.length) {
    payload.attachments = [
      ...await getOutgoingAttachmentsByIds(payload.accountId, uploadedAttachmentIds),
      ...payload.attachments,
    ]
    assertOutgoingAttachmentLimits(payload.attachments)
  }

  const newRecipientDomains = await findNewRecipientDomains(payload.accountId, payload)
  if (agent.requireWriteConfirmation || !agent.allowWriteWithoutConfirmation || !getCachedSystemSettings().allowAgentAutoExecute || newRecipientDomains.length > 0) {
    const attachmentSummary = summarizeOutgoingAttachments(payload.attachments)
    const operation = await prisma.agentOperation.create({
      data: {
        agentAppId: agent.id,
        type: 'send_message',
        status: 'pending',
        accountId: payload.accountId,
        targetType: 'sentMessage',
        payloadJson: JSON.stringify(payload),
        summaryJson: JSON.stringify(buildSendSummary(agent.name, payload, newRecipientDomains)),
        riskLevel: 'high',
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    })

    await auditAgentSuccess(event, agent, {
      action: 'agent.send.pending',
      targetType: 'agentOperation',
      targetId: operation.id,
      accountId: payload.accountId,
      metadata: {
        confirmationStatus: 'pending',
        to: payload.to,
        subject: payload.subject,
        fromName: payload.fromName ?? null,
        bodyType: getBodyType(payload),
        newRecipientDomains,
        ...attachmentSummary,
      },
    })

    return {
      ok: false,
      requiresConfirmation: true,
      operation,
      accountResolution,
    }
  }

  try {
    const result = await sendMail(payload)
    await auditAgentSuccess(event, agent, {
      action: 'agent.send.success',
      targetType: 'sentMessage',
      targetId: result.messageId,
      accountId: payload.accountId,
      metadata: {
        confirmationStatus: 'not_required',
        to: payload.to,
        subject: payload.subject,
        fromName: payload.fromName ?? null,
        bodyType: getBodyType(payload),
        ...summarizeOutgoingAttachments(payload.attachments),
        sendResult: {
          ok: result.ok,
          messageId: result.messageId,
          remoteAppend: result.remoteAppend,
        },
      },
    })
    return { ok: true, result, accountResolution }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: 'agent.send.failure',
      accountId: payload.accountId,
      errorSummary: errorSummary(error),
      metadata: {
        agentAppId: agent.id,
        credentialId: agent.credentialId,
        confirmationStatus: 'not_required',
        to: payload.to,
        subject: payload.subject,
        fromName: payload.fromName ?? null,
        bodyType: getBodyType(payload),
        ...summarizeOutgoingAttachments(payload.attachments),
      },
    })
    throw error
  }
})

function buildSendSummary(agentName: string, payload: ReturnType<typeof normalizeSendPayload>, newRecipientDomains: string[] = []) {
  return {
    agentName,
    accountId: payload.accountId,
    to: payload.to,
    cc: payload.cc ?? null,
    bcc: payload.bcc ?? null,
    subject: payload.subject,
    fromName: payload.fromName ?? null,
    bodyPreview: (payload.bodyText ?? payload.bodyHtml ?? '').slice(0, 500),
    bodyType: getBodyType(payload),
    ...summarizeOutgoingAttachments(payload.attachments),
    risks: [
      'Agent 发信会代表该邮箱对外发送邮件，请确认收件人、主题和正文。',
      ...(newRecipientDomains.length ? [`首次向新域名发信：${newRecipientDomains.join('、')}`] : []),
      ...(payload.attachments.length ? ['邮件包含附件，请确认附件名称、类型和大小符合预期。'] : []),
    ],
  }
}

function getBodyType(payload: ReturnType<typeof normalizeSendPayload>) {
  if (payload.bodyText && payload.bodyHtml) return 'plain_and_html'
  if (payload.bodyHtml) return 'html'
  if (payload.bodyText) return 'plain'
  return 'attachment_only'
}
