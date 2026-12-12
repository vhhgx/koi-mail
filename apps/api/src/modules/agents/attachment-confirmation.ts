import type Koa from 'koa'
import { auditAgentSuccessLocal } from './audit.js'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { serializeAgentOperation } from './operation-service.js'
import { type AgentIdentity } from './types.js'

export async function assertConfirmedAgentAttachmentDownloadLocal(operationId: string | null | undefined, agent: AgentIdentity, attachment: {
  id: string
  accountId: string
}) {
  if (!operationId) return false
  const operation = await prisma.agentOperation.findUnique({ where: { id: operationId } })
  if (
    !operation
    || operation.agentAppId !== agent.id
    || operation.type !== 'download_attachment'
    || operation.targetId !== attachment.id
    || operation.accountId !== attachment.accountId
  ) {
    throw createHttpError(403, '附件下载确认操作不匹配', 'AGENT_ATTACHMENT_CONFIRMATION_MISMATCH')
  }
  if (operation.status === 'cancelled' || operation.status === 'expired') {
    throw createAttachmentConfirmationStatusErrorLocal(operation.status)
  }
  if (operation.status !== 'confirmed' && operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createAttachmentConfirmationStatusErrorLocal('expired')
  }
  if (operation.status !== 'confirmed') {
    throw createAttachmentConfirmationStatusErrorLocal(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createAttachmentConfirmationStatusErrorLocal('expired')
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

export async function createAgentAttachmentDownloadOperationLocal(ctx: Koa.Context, agent: AgentIdentity, attachment: {
  id: string
  accountId: string
  emailId: string | null
  filename: string
  contentType: string
  size: number
}) {
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: 'download_attachment',
      status: 'pending',
      accountId: attachment.accountId,
      targetType: 'mailAttachment',
      targetId: attachment.id,
      payloadJson: JSON.stringify({ attachmentId: attachment.id, source: 'agent-api' }),
      summaryJson: JSON.stringify({
        agentName: agent.name,
        accountId: attachment.accountId,
        emailId: attachment.emailId,
        attachmentId: attachment.id,
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
        subject: `下载附件：${attachment.filename}`,
        risks: ['Agent 将下载较大的邮件附件，请确认附件来源和业务必要性。'],
      }),
      riskLevel: 'medium',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })

  await auditAgentSuccessLocal(ctx, agent, {
    action: 'agent.attachment.download.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId: attachment.accountId,
    metadata: {
      attachmentId: attachment.id,
      filename: attachment.filename,
      size: attachment.size,
    },
  })

  return serializeAgentOperation(operation)
}

function createAttachmentConfirmationStatusErrorLocal(status: string) {
  if (status === 'cancelled') {
    return createHttpError(409, '用户已拒绝附件下载确认，请重新发起请求或调整操作范围', 'AGENT_ATTACHMENT_CONFIRMATION_CANCELLED', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createHttpError(410, '附件下载确认已过期，请重新发起下载请求', 'AGENT_ATTACHMENT_CONFIRMATION_EXPIRED', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createHttpError(400, '附件下载尚未确认，请等待用户确认后带 operationId 重试', 'AGENT_ATTACHMENT_NOT_CONFIRMED', {
    operationStatus: status,
    reason: 'not_confirmed',
    retryable: true,
  })
}
