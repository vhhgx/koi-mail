import type Koa from 'koa'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { parseJsonObject } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { type AuthUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export async function listAgentOperationsLocal(status: string, accountIds: string[]) {
  const operations = await prisma.agentOperation.findMany({
    where: { ...(status === 'all' ? {} : { status }), accountId: { in: accountIds } },
    orderBy: { requestedAt: 'desc' },
    take: 100,
    include: {
      agentApp: {
        select: { id: true, name: true, status: true },
      },
    },
  })

  return operations.map(serializeAgentOperation)
}

export async function listConfirmableAgentOperationsForUserLocal(user: AuthUser) {
  const sendAccountIds = await getAuthorizedAccountIds(user, 'canSend') ?? []
  const readAccountIds = await getAuthorizedAccountIds(user, 'canRead') ?? []
  const writeAccountIds = await getAuthorizedAccountIds(user, 'canWrite') ?? []
  const where = {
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
        type: { in: ['delete_message', 'batch_messages'] },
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

  return operations.map(serializeAgentOperation)
}

function confirmationAuditMetadata(operation: { agentAppId: string, type: string, summaryJson: string }) {
  const { agentAppId, type } = operation
  if (type !== 'send_message' && type !== 'reply_message') return { agentAppId, type }

  const { to, attachmentCount, attachmentTotalBytes } = parseJsonObject(operation.summaryJson) ?? {}
  return { agentAppId, type, to, attachmentCount, attachmentTotalBytes }
}

export async function confirmAgentOperationLocal(ctx: Koa.Context, id: string, actor: AuthUser) {
  const operation = await getPendingAgentOperationLocal(ctx, id, actor)
  await assertCanHandleAgentOperationLocal(actor, operation)

  const updated = await prisma.agentOperation.update({
    where: { id },
    data: {
      status: 'confirmed',
      confirmedByUserId: actor.id,
      confirmedAt: new Date(),
    },
  })

  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: actor.id,
    actorEmail: actor.email,
    action: confirmAgentOperationAuditAction(actor, operation.type),
    targetType: 'agentOperation',
    targetId: id,
    accountId: operation.accountId,
    metadata: confirmationAuditMetadata(operation),
  })

  return { ok: true, operation: updated, requiresAgentRetry: true }
}

export async function cancelAgentOperationLocal(ctx: Koa.Context, id: string, actor: AuthUser) {
  const operation = await getPendingAgentOperationLocal(ctx, id, actor)
  await assertCanHandleAgentOperationLocal(actor, operation)

  const updated = await prisma.agentOperation.update({
    where: { id },
    data: {
      status: 'cancelled',
      confirmedByUserId: actor.id,
      confirmedAt: new Date(),
    },
  })

  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: actor.id,
    actorEmail: actor.email,
    action: agentOperationAuditPrefix(actor, 'cancel'),
    targetType: 'agentOperation',
    targetId: id,
    accountId: operation.accountId,
    metadata: { agentAppId: operation.agentAppId, type: operation.type },
  })

  return { ok: true, operation: updated }
}

async function getPendingAgentOperationLocal(ctx: Koa.Context, id: string, actor: AuthUser) {
  const operation = await prisma.agentOperation.findUnique({
    where: { id },
    include: { agentApp: true },
  })
  if (!operation) {
    throw createHttpError(404, 'Agent 操作不存在', 'AGENT_OPERATION_NOT_FOUND')
  }
  if (operation.status !== 'pending') {
    throw createAgentOperationStatusError(operation.status)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({
      where: { id },
      data: { status: 'expired' },
    })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: actor.id,
      actorEmail: actor.email,
      action: agentOperationAuditPrefix(actor, 'expired'),
      targetType: 'agentOperation',
      targetId: id,
      accountId: operation.accountId,
      status: 'failure',
      errorSummary: 'Agent 操作已过期',
      metadata: { agentAppId: operation.agentAppId, type: operation.type },
    })
    throw createHttpError(400, 'Agent 操作已过期', 'AGENT_OPERATION_EXPIRED')
  }
  if (!['send_message', 'reply_message', 'download_attachment', 'delete_message', 'batch_messages'].includes(operation.type)) {
    throw createHttpError(400, 'Agent 操作类型不支持', 'AGENT_OPERATION_TYPE_UNSUPPORTED')
  }
  return operation
}

function createAgentOperationStatusError(status: string) {
  if (status === 'cancelled') {
    return createHttpError(409, '用户已拒绝该 Agent 操作，请重新发起请求或调整操作范围', 'AGENT_OPERATION_CANCELLED', {
      operationStatus: status,
      reason: 'user_cancelled',
      retryable: false,
    })
  }
  if (status === 'expired') {
    return createHttpError(410, 'Agent 操作已过期，请重新发起请求', 'AGENT_OPERATION_EXPIRED', {
      operationStatus: status,
      reason: 'expired',
      retryable: true,
    })
  }
  return createHttpError(400, 'Agent 操作不是待确认状态', 'AGENT_OPERATION_NOT_PENDING', {
    operationStatus: status,
    reason: 'not_pending',
    retryable: false,
  })
}

async function assertCanHandleAgentOperationLocal(actor: AuthUser, operation: Awaited<ReturnType<typeof getPendingAgentOperationLocal>>) {
  if (!operation.accountId) {
    throw createHttpError(403, 'Agent 操作缺少邮箱账号，无法确认', 'AGENT_OPERATION_ACCOUNT_REQUIRED')
  }

  const permission = operation.type === 'download_attachment'
    ? 'canRead'
    : operation.type === 'delete_message' || operation.type === 'batch_messages'
      ? 'canWrite'
      : 'canSend'
  const authorizedAccountIds = await getAuthorizedAccountIds(actor, permission)
  const authorized = authorizedAccountIds === null || authorizedAccountIds.includes(operation.accountId)

  if (!authorized) {
    throw createHttpError(403, '没有确认该 Agent 操作的权限', 'AGENT_OPERATION_CONFIRM_PERMISSION_REQUIRED')
  }
}

export function serializeAgentOperation<T extends { payloadJson: string, summaryJson: string }>(operation: T) {
  return {
    ...operation,
    payload: parseJsonObject(operation.payloadJson),
    summary: parseJsonObject(operation.summaryJson),
  }
}

function agentOperationAuditPrefix(actor: AuthUser, action: string) {
  return `${actor.role === 'admin' ? 'admin' : 'user'}.agentOperation.${action}`
}

function confirmAgentOperationAuditAction(actor: AuthUser, type: string) {
  if (type === 'send_message') return agentOperationAuditPrefix(actor, 'confirmSend')
  if (type === 'reply_message') return agentOperationAuditPrefix(actor, 'confirmReply')
  if (type === 'delete_message') return agentOperationAuditPrefix(actor, 'confirmDelete')
  if (type === 'batch_messages') return agentOperationAuditPrefix(actor, 'confirmBatch')
  return agentOperationAuditPrefix(actor, 'confirmAttachmentDownload')
}
