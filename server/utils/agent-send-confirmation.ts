import type { AgentIdentity } from './agent-auth'
import { normalizeSendPayload } from './message-validation'
import { prisma } from './prisma'
import { createApiError } from './route-errors'

type OutgoingOperationType = 'send_message' | 'reply_message'

export async function getConfirmedOutgoingMessageOperation(
  operationId: string | null | undefined,
  agent: Pick<AgentIdentity, 'id'>,
  type: OutgoingOperationType,
  options: {
    accountId?: string | null
    targetId?: string | null
    payload?: ReturnType<typeof normalizeSendPayload>
  } = {},
) {
  if (!operationId) return null

  const operation = await prisma.agentOperation.findUnique({
    where: { id: operationId },
  })

  if (
    !operation
    || operation.agentAppId !== agent.id
    || operation.type !== type
  ) {
    throw createApiError(403, 'AGENT_SEND_CONFIRMATION_MISMATCH', '发信确认操作不匹配')
  }

  const payload = normalizeSendPayload(parseJson(operation.payloadJson))

  if (
    (options.accountId && operation.accountId !== options.accountId)
    || (options.targetId && operation.targetId !== options.targetId)
    || operation.accountId !== payload.accountId
    || (options.payload && !samePayload(payload, options.payload))
  ) {
    throw createApiError(403, 'AGENT_SEND_CONFIRMATION_MISMATCH', '发信确认操作不匹配')
  }

  if (operation.status === 'cancelled' || operation.status === 'expired') {
    throw createOutgoingConfirmationStatusError(operation.status)
  }
  if (operation.status !== 'confirmed' && operation.expiresAt && operation.expiresAt <= new Date()) {
    await markOutgoingMessageOperationExpired(operation.id)
    throw createOutgoingConfirmationStatusError('expired')
  }
  if (operation.status !== 'confirmed') {
    throw createOutgoingConfirmationStatusError(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await markOutgoingMessageOperationExpired(operation.id)
    throw createOutgoingConfirmationStatusError('expired')
  }

  return { operation, payload }
}

export async function markOutgoingMessageOperationExecuted(operationId: string | null | undefined) {
  if (!operationId) return
  await prisma.agentOperation.update({
    where: { id: operationId },
    data: {
      status: 'executed',
      executedAt: new Date(),
    },
  })
}

export async function markOutgoingMessageOperationFailed(operationId: string | null | undefined, errorSummary: string) {
  if (!operationId) return
  await prisma.agentOperation.update({
    where: { id: operationId },
    data: {
      status: 'failed',
      errorSummary,
    },
  }).catch(() => undefined)
}

function createOutgoingConfirmationStatusError(status: string) {
  if (status === 'cancelled') {
    return createApiError(409, 'AGENT_SEND_CONFIRMATION_CANCELLED', '用户已拒绝发信确认，邮件未发送；请重新发起请求或调整操作范围', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createApiError(410, 'AGENT_SEND_CONFIRMATION_EXPIRED', '发信确认已过期，邮件未发送；请重新发起发信请求', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createApiError(400, 'AGENT_SEND_NOT_CONFIRMED', '发信操作尚未确认，请等待用户确认后带 operationId 重试', {
    operationStatus: status,
    reason: 'not_confirmed',
    retryable: true,
  })
}

async function markOutgoingMessageOperationExpired(operationId: string) {
  await prisma.agentOperation.update({
    where: { id: operationId },
    data: { status: 'expired' },
  })
}

function samePayload(left: ReturnType<typeof normalizeSendPayload>, right: ReturnType<typeof normalizeSendPayload>) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function parseJson(value: string | null | undefined) {
  if (!value) return {}
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
