import type { H3Event } from 'h3'
import { auditAgentSuccess, type AgentIdentity } from './agent-auth'
import type { BatchEmailAction } from './email-batch'
import { prisma } from './prisma'
import { createApiError } from './route-errors'

type BatchEmailForConfirmation = {
  id: string
  accountId: string
  subject: string
  fromAddress: string
}

export async function createBatchMessagesOperation(
  event: H3Event | null,
  agent: Pick<AgentIdentity, 'id' | 'name'>,
  accountId: string,
  emails: BatchEmailForConfirmation[],
  action: BatchEmailAction,
  source: 'agent-api' | 'mcp',
) {
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: 'batch_messages',
      status: 'pending',
      accountId,
      targetType: 'email',
      targetId: null,
      payloadJson: JSON.stringify({
        ids: emails.map((email) => email.id),
        action,
        source,
      }),
      summaryJson: JSON.stringify({
        agentName: agent.name,
        accountId,
        action,
        count: emails.length,
        samples: emails.slice(0, 10).map((email) => ({
          id: email.id,
          subject: email.subject,
          fromAddress: email.fromAddress,
        })),
        risks: ['Agent 将批量修改邮件状态；请确认操作范围和动作类型。'],
      }),
      riskLevel: action === 'delete' ? 'high' : 'medium',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })

  await auditAgentSuccess(event, agent, {
    action: source === 'mcp' ? 'mcp.batch_messages.pending' : 'agent.messages.batch.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId,
    metadata: {
      action,
      count: emails.length,
    },
  })

  return operation
}

export async function assertConfirmedBatchMessages(
  operationId: string | null | undefined,
  agent: Pick<AgentIdentity, 'id'>,
  accountId: string,
  ids: string[],
  action: BatchEmailAction,
) {
  if (!operationId) {
    return false
  }

  const operation = await prisma.agentOperation.findUnique({
    where: { id: operationId },
  })
  const payload = parsePayload(operation?.payloadJson)

  if (
    !operation
    || operation.agentAppId !== agent.id
    || operation.type !== 'batch_messages'
    || operation.accountId !== accountId
    || payload.action !== action
    || !sameIds(payload.ids, ids)
  ) {
    throw createApiError(403, 'AGENT_BATCH_CONFIRMATION_MISMATCH', '批量操作确认不匹配')
  }
  if (operation.status === 'cancelled' || operation.status === 'expired') {
    throw createBatchConfirmationStatusError(operation.status)
  }
  if (operation.status !== 'confirmed' && operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createBatchConfirmationStatusError('expired')
  }
  if (operation.status !== 'confirmed') {
    throw createBatchConfirmationStatusError(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id: operation.id },
      data: { status: 'expired' },
    })
    throw createBatchConfirmationStatusError('expired')
  }

  return true
}

function createBatchConfirmationStatusError(status: string) {
  if (status === 'cancelled') {
    return createApiError(409, 'AGENT_BATCH_CONFIRMATION_CANCELLED', '用户已拒绝批量操作确认，邮件未被批量修改；请重新发起请求或缩小范围', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createApiError(410, 'AGENT_BATCH_CONFIRMATION_EXPIRED', '批量操作确认已过期，邮件未被批量修改；请重新发起请求', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createApiError(400, 'AGENT_BATCH_NOT_CONFIRMED', '批量操作尚未确认，请等待用户确认后带 operationId 重试', {
    operationStatus: status,
    reason: 'not_confirmed',
    retryable: true,
  })
}

export async function markBatchMessagesOperationExecuted(operationId: string | null | undefined) {
  if (!operationId) return
  await prisma.agentOperation.update({
    where: { id: operationId },
    data: {
      status: 'executed',
      executedAt: new Date(),
    },
  })
}

function parsePayload(value: string | null | undefined): { ids: string[], action?: string } {
  if (!value) return { ids: [] }
  try {
    const parsed = JSON.parse(value)
    return {
      ids: Array.isArray(parsed?.ids) ? parsed.ids.filter((item: unknown): item is string => typeof item === 'string') : [],
      action: typeof parsed?.action === 'string' ? parsed.action : undefined,
    }
  } catch {
    return { ids: [] }
  }
}

function sameIds(left: string[], right: string[]) {
  if (left.length !== right.length) return false
  const rightSet = new Set(right)
  return left.every((id) => rightSet.has(id))
}
