import { auditAgentSuccess, requireAgentEmailPermission, resolveAgentAccountForAction } from '../../../../utils/agent-auth'
import { auditFailure, errorSummary } from '../../../../utils/audit'
import { assertOutgoingAttachmentLimits, getOutgoingAttachmentsByIds, normalizeAttachmentIds, summarizeOutgoingAttachments } from '../../../../utils/attachments'
import { assertWritableAccount } from '../../../../utils/message-list-validation'
import { normalizeSendPayload } from '../../../../utils/message-validation'
import { prisma } from '../../../../utils/prisma'
import { sendMail } from '../../../../utils/real-mail'
import { getCachedSystemSettings } from '../../../../utils/system-settings'
import { findNewRecipientDomains } from '../../../../utils/recipient-risk'
import { createApiError } from '../../../../utils/route-errors'
import { getConfirmedOutgoingMessageOperation, markOutgoingMessageOperationExecuted, markOutgoingMessageOperationFailed } from '../../../../utils/agent-send-confirmation'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { agent, accountId: sourceAccountId } = await requireAgentEmailPermission(event, id, 'canRead')
  const body = await readBody(event)
  const operationId = typeof body?.operationId === 'string' && body.operationId.trim() ? body.operationId.trim() : null

  const source = await prisma.email.findUnique({
    where: { id },
    select: {
      id: true,
      accountId: true,
      messageId: true,
      referencesJson: true,
      subject: true,
      fromAddress: true,
      fromName: true,
      isDeleted: true,
    },
  })
  if (!source || source.isDeleted) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  if (operationId) {
    const confirmed = await getConfirmedOutgoingMessageOperation(operationId, agent, 'reply_message', { targetId: source.id })
    if (!confirmed) {
      throw new Error('unreachable')
    }
    const payload = confirmed.payload
    await assertWritableAccount(payload.accountId)
    try {
      const result = await sendMail(payload)
      await markOutgoingMessageOperationExecuted(operationId)
      await auditAgentSuccess(event, agent, {
        action: 'agent.reply.success',
        targetType: 'agentOperation',
        targetId: operationId,
        accountId: payload.accountId,
        metadata: {
          confirmationStatus: 'confirmed',
          sourceEmailId: source.id,
          sourceAccountId: source.accountId,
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
        action: 'agent.reply.failure',
        targetType: 'agentOperation',
        targetId: operationId,
        accountId: payload.accountId,
        errorSummary: errorSummary(error),
        metadata: {
          agentAppId: agent.id,
          credentialId: agent.credentialId,
          confirmationStatus: 'confirmed',
          sourceEmailId: source.id,
          sourceAccountId: source.accountId,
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

  const requestedAccountId = typeof body?.accountId === 'string' && body.accountId.trim() ? body.accountId.trim() : null
  const accountResolution = await resolveAgentAccountForAction(event, agent, requestedAccountId, 'canSend')
  const replyAccountId = accountResolution.accountId
  await assertWritableAccount(replyAccountId)
  const references = [...deserializeReferences(source.referencesJson), source.messageId].filter(Boolean)
  const payload = normalizeSendPayload({
    ...body,
    accountId: replyAccountId,
    to: typeof body?.to === 'string' && body.to.trim() ? body.to : source.fromAddress,
    subject: typeof body?.subject === 'string' && body.subject.trim()
      ? body.subject
      : buildReplySubject(source.subject),
    inReplyTo: source.messageId,
    references,
  })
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
        type: 'reply_message',
        status: 'pending',
        accountId: replyAccountId,
        targetType: 'email',
        targetId: source.id,
        payloadJson: JSON.stringify(payload),
        summaryJson: JSON.stringify(buildReplySummary(agent.name, source, payload, newRecipientDomains)),
        riskLevel: 'high',
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    })

    await auditAgentSuccess(event, agent, {
      action: 'agent.reply.pending',
      targetType: 'agentOperation',
      targetId: operation.id,
      accountId: replyAccountId,
      metadata: {
        confirmationStatus: 'pending',
        sourceEmailId: source.id,
        sourceAccountId: source.accountId,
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
      action: 'agent.reply.success',
      targetType: 'email',
      targetId: source.id,
      accountId: replyAccountId,
      metadata: {
        confirmationStatus: 'not_required',
        sourceEmailId: source.id,
        sourceAccountId: source.accountId,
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
      action: 'agent.reply.failure',
      targetType: 'email',
      targetId: source.id,
      accountId: replyAccountId,
      errorSummary: errorSummary(error),
      metadata: {
        agentAppId: agent.id,
        credentialId: agent.credentialId,
        confirmationStatus: 'not_required',
        sourceEmailId: source.id,
        sourceAccountId: source.accountId,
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

function buildReplySubject(subject: string) {
  return subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`
}

function deserializeReferences(value: string | null | undefined) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

function buildReplySummary(
  agentName: string,
  source: { id: string, fromAddress: string, fromName: string | null, subject: string },
  payload: ReturnType<typeof normalizeSendPayload>,
  newRecipientDomains: string[] = [],
) {
  return {
    agentName,
    sourceEmailId: source.id,
    sourceFrom: source.fromName ? `${source.fromName} <${source.fromAddress}>` : source.fromAddress,
    sourceSubject: source.subject,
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
      'Agent 回复会代表该邮箱对外发送邮件，请确认上下文、收件人和正文。',
      ...(newRecipientDomains.length ? [`首次向新域名发信：${newRecipientDomains.join('、')}`] : []),
      ...(payload.attachments.length ? ['回复包含附件，请确认附件名称、类型和大小符合预期。'] : []),
    ],
  }
}

function getBodyType(payload: ReturnType<typeof normalizeSendPayload>) {
  if (payload.bodyText && payload.bodyHtml) return 'plain_and_html'
  if (payload.bodyHtml) return 'html'
  if (payload.bodyText) return 'plain'
  return 'attachment_only'
}
