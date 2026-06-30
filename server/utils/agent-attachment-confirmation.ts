import type { H3Event } from 'h3'
import { auditAgentSuccess } from './agent-auth'
import { prisma } from './prisma'
import { createApiError } from './route-errors'

type AgentIdentity = {
  id: string
  name: string
}

type AttachmentForConfirmation = {
  id: string
  accountId: string
  emailId: string | null
  filename: string
  contentType: string
  size: number
}

export async function createAttachmentDownloadOperation(
  event: H3Event | null,
  agent: AgentIdentity,
  attachment: AttachmentForConfirmation,
  source: 'agent-api' | 'mcp',
) {
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: 'download_attachment',
      status: 'pending',
      accountId: attachment.accountId,
      targetType: 'mailAttachment',
      targetId: attachment.id,
      payloadJson: JSON.stringify({
        attachmentId: attachment.id,
        source,
      }),
      summaryJson: JSON.stringify(buildAttachmentSummary(agent.name, attachment)),
      riskLevel: 'medium',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })

  await auditAgentSuccess(event, agent, {
    action: source === 'mcp' ? 'mcp.attachment.download.pending' : 'agent.attachment.download.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId: attachment.accountId,
    metadata: {
      attachmentId: attachment.id,
      filename: attachment.filename,
      size: attachment.size,
    },
  })

  return operation
}

export async function assertConfirmedAttachmentDownload(
  operationId: string | null | undefined,
  agent: AgentIdentity,
  attachment: AttachmentForConfirmation,
) {
  if (!operationId) {
    return false
  }

  const operation = await prisma.agentOperation.findUnique({
    where: { id: operationId },
  })

  if (
    !operation
    || operation.agentAppId !== agent.id
    || operation.type !== 'download_attachment'
    || operation.targetId !== attachment.id
    || operation.accountId !== attachment.accountId
  ) {
    throw createApiError(403, 'AGENT_ATTACHMENT_CONFIRMATION_MISMATCH', '附件下载确认操作不匹配')
  }
  if (operation.status === 'cancelled' || operation.status === 'expired') {
    throw createAttachmentConfirmationStatusError(operation.status)
  }
  if (operation.status !== 'confirmed' && operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createAttachmentConfirmationStatusError('expired')
  }
  if (operation.status !== 'confirmed') {
    throw createAttachmentConfirmationStatusError(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createAttachmentConfirmationStatusError('expired')
  }

  await prisma.agentOperation.update({
    where: { id: operation.id },
    data: {
      status: 'executed',
      executedAt: new Date(),
    },
  })

  return true
}

function createAttachmentConfirmationStatusError(status: string) {
  if (status === 'cancelled') {
    return createApiError(409, 'AGENT_ATTACHMENT_CONFIRMATION_CANCELLED', '用户已拒绝附件下载确认，请重新发起请求或调整操作范围', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createApiError(410, 'AGENT_ATTACHMENT_CONFIRMATION_EXPIRED', '附件下载确认已过期，请重新发起下载请求', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createApiError(400, 'AGENT_ATTACHMENT_NOT_CONFIRMED', '附件下载尚未确认，请等待用户确认后带 operationId 重试', {
    operationStatus: status,
    reason: 'not_confirmed',
    retryable: true,
  })
}

function buildAttachmentSummary(agentName: string, attachment: AttachmentForConfirmation) {
  return {
    agentName,
    accountId: attachment.accountId,
    emailId: attachment.emailId,
    attachmentId: attachment.id,
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: attachment.size,
    subject: `下载附件：${attachment.filename}`,
    risks: ['Agent 将下载较大的邮件附件，请确认附件来源和业务必要性。'],
  }
}
