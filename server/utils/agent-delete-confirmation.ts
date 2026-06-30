import type { H3Event } from 'h3'
import { auditAgentSuccess } from './agent-auth'
import { prisma } from './prisma'
import { createApiError } from './route-errors'

type AgentIdentity = {
  id: string
  name: string
}

type EmailForDeleteConfirmation = {
  id: string
  accountId: string
  subject: string
  fromAddress: string
}

export async function createDeleteMessageOperation(
  event: H3Event | null,
  agent: AgentIdentity,
  email: EmailForDeleteConfirmation,
  source: 'agent-api' | 'mcp',
) {
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: 'delete_message',
      status: 'pending',
      accountId: email.accountId,
      targetType: 'email',
      targetId: email.id,
      payloadJson: JSON.stringify({
        emailId: email.id,
        source,
      }),
      summaryJson: JSON.stringify({
        agentName: agent.name,
        accountId: email.accountId,
        emailId: email.id,
        subject: email.subject,
        fromAddress: email.fromAddress,
        risks: ['Agent 将删除邮件，请确认邮件来源和业务必要性。'],
      }),
      riskLevel: 'high',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })

  await auditAgentSuccess(event, agent, {
    action: source === 'mcp' ? 'mcp.delete_message.pending' : 'agent.message.delete.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId: email.accountId,
    metadata: {
      emailId: email.id,
      subject: email.subject,
    },
  })

  return operation
}

export async function assertConfirmedDeleteMessage(
  operationId: string | null | undefined,
  agent: AgentIdentity,
  email: EmailForDeleteConfirmation,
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
    || operation.type !== 'delete_message'
    || operation.targetId !== email.id
    || operation.accountId !== email.accountId
  ) {
    throw createApiError(403, 'AGENT_DELETE_CONFIRMATION_MISMATCH', '删除确认操作不匹配')
  }
  if (operation.status === 'cancelled' || operation.status === 'expired') {
    throw createDeleteConfirmationStatusError(operation.status)
  }
  if (operation.status !== 'confirmed' && operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createDeleteConfirmationStatusError('expired')
  }
  if (operation.status !== 'confirmed') {
    throw createDeleteConfirmationStatusError(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createDeleteConfirmationStatusError('expired')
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

function createDeleteConfirmationStatusError(status: string) {
  if (status === 'cancelled') {
    return createApiError(409, 'AGENT_DELETE_CONFIRMATION_CANCELLED', '用户已拒绝删除确认，邮件未删除；请重新发起请求或调整操作范围', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createApiError(410, 'AGENT_DELETE_CONFIRMATION_EXPIRED', '删除确认已过期，邮件未删除；请重新发起删除请求', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createApiError(400, 'AGENT_DELETE_NOT_CONFIRMED', '删除操作尚未确认，请等待用户确认后带 operationId 重试', {
    operationStatus: status,
    reason: 'not_confirmed',
    retryable: true,
  })
}
