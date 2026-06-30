import type { H3Event } from 'h3'
import { getAuthorizedAccountIds, type AuthUser } from './auth'
import { auditFailure, auditSuccess } from './audit'
import { prisma } from './prisma'
import { createApiError } from './route-errors'

type AgentOperationActor = AuthUser

export async function listConfirmableAgentOperationsForUser(user: AuthUser) {
  const sendAccountIds = user.role === 'admin' ? [] : await getAuthorizedAccountIds(user, 'canSend') ?? []
  const readAccountIds = user.role === 'admin' ? [] : await getAuthorizedAccountIds(user, 'canRead') ?? []
  const writeAccountIds = user.role === 'admin' ? [] : await getAuthorizedAccountIds(user, 'canWrite') ?? []
  const where = user.role === 'admin'
    ? { status: 'pending' }
    : {
        status: 'pending',
        OR: [
          {
            type: { in: ['send_message', 'reply_message'] },
            accountId: { in: sendAccountIds },
          },
          {
            type: 'download_attachment',
            accountId: { in: readAccountIds },
          },
          {
            type: 'batch_messages',
            accountId: { in: writeAccountIds },
          },
        ],
      }

  const operations = await prisma.agentOperation.findMany({
    where,
    orderBy: { requestedAt: 'desc' },
    take: 100,
    include: {
      agentApp: {
        select: { id: true, name: true, status: true },
      },
    },
  })

  return operations.map((operation) => ({
    ...operation,
    payload: parseJson(operation.payloadJson),
    summary: parseJson(operation.summaryJson),
  }))
}

export async function confirmAgentOperation(event: H3Event, id: string, actor: AgentOperationActor) {
  const operation = await getPendingOperation(event, id, actor)
  await assertCanHandleAgentOperation(actor, operation)

  const updated = await prisma.agentOperation.update({
    where: { id },
    data: {
      status: 'confirmed',
      confirmedByUserId: actor.id,
      confirmedAt: new Date(),
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: actor.id,
    actorEmail: actor.email,
    action: confirmAuditAction(actor, operation.type),
    targetType: 'agentOperation',
    targetId: id,
    accountId: operation.accountId,
    metadata: {
      agentAppId: operation.agentAppId,
      type: operation.type,
      payload: parseJson(operation.payloadJson),
    },
  })

  return { ok: true, operation: updated, requiresAgentRetry: true }
}

export async function cancelAgentOperation(event: H3Event, id: string, actor: AgentOperationActor) {
  const operation = await getPendingOperation(event, id, actor)
  await assertCanHandleAgentOperation(actor, operation)

  const updated = await prisma.agentOperation.update({
    where: { id },
    data: {
      status: 'cancelled',
      confirmedByUserId: actor.id,
      confirmedAt: new Date(),
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: actor.id,
    actorEmail: actor.email,
    action: operationAuditPrefix(actor, 'cancel'),
    targetType: 'agentOperation',
    targetId: id,
    accountId: operation.accountId,
    metadata: { agentAppId: operation.agentAppId, type: operation.type },
  })

  return { ok: true, operation: updated }
}

async function getPendingOperation(event: H3Event, id: string, actor: AgentOperationActor) {
  const operation = await prisma.agentOperation.findUnique({
    where: { id },
    include: { agentApp: true },
  })
  if (!operation) {
    throw createApiError(404, 'AGENT_OPERATION_NOT_FOUND', 'Agent 操作不存在')
  }
  if (operation.status !== 'pending') {
    throw createOperationStatusError(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id },
      data: { status: 'expired' },
    })
    await auditFailure(event, {
      actorType: 'user',
      actorId: actor.id,
      actorEmail: actor.email,
      action: operationAuditPrefix(actor, 'expired'),
      targetType: 'agentOperation',
      targetId: id,
      accountId: operation.accountId,
      errorSummary: 'Agent 操作已过期',
      metadata: { agentAppId: operation.agentAppId, type: operation.type },
    })
    throw createApiError(400, 'AGENT_OPERATION_EXPIRED', 'Agent 操作已过期')
  }
  if (!['send_message', 'reply_message', 'download_attachment', 'delete_message', 'batch_messages'].includes(operation.type)) {
    throw createApiError(400, 'AGENT_OPERATION_TYPE_UNSUPPORTED', 'Agent 操作类型不支持')
  }
  return operation
}

function createOperationStatusError(status: string) {
  if (status === 'cancelled') {
    return createApiError(409, 'AGENT_OPERATION_CANCELLED', '用户已拒绝该 Agent 操作，请重新发起请求或调整操作范围', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createApiError(410, 'AGENT_OPERATION_EXPIRED', 'Agent 操作已过期，请重新发起请求', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createApiError(400, 'AGENT_OPERATION_NOT_PENDING', 'Agent 操作不是待确认状态', {
    operationStatus: status,
    reason: 'not_pending',
    retryable: false,
  })
}

async function assertCanHandleAgentOperation(
  actor: AgentOperationActor,
  operation: Awaited<ReturnType<typeof getPendingOperation>>,
) {
  if (actor.role === 'admin') return
  if (!operation.accountId) {
    throw createApiError(403, 'AGENT_OPERATION_ACCOUNT_REQUIRED', 'Agent 操作缺少邮箱账号，无法确认')
  }

  const permission = operation.type === 'download_attachment'
    ? 'canRead'
    : operation.type === 'delete_message' || operation.type === 'batch_messages'
      ? 'canWrite'
      : 'canSend'
  const authorizedAccountIds = await getAuthorizedAccountIds(actor, permission)
  const authorized = authorizedAccountIds === null || authorizedAccountIds.includes(operation.accountId)

  if (!authorized) {
    throw createApiError(403, 'AGENT_OPERATION_CONFIRM_PERMISSION_REQUIRED', '没有确认该 Agent 操作的权限')
  }
}

function operationAuditPrefix(actor: AgentOperationActor, action: string) {
  return `${actor.role === 'admin' ? 'admin' : 'user'}.agentOperation.${action}`
}

function confirmAuditAction(actor: AgentOperationActor, type: string) {
  if (type === 'send_message') return operationAuditPrefix(actor, 'confirmSend')
  if (type === 'reply_message') return operationAuditPrefix(actor, 'confirmReply')
  if (type === 'delete_message') return operationAuditPrefix(actor, 'confirmDelete')
  if (type === 'batch_messages') return operationAuditPrefix(actor, 'confirmBatch')
  return operationAuditPrefix(actor, 'confirmAttachmentDownload')
}

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
