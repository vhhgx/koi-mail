import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'

export async function assertConfirmedAgentOperationStatusLocal(operation: { id: string, status: string, expiresAt: Date | null }, kind: 'delete' | 'batch') {
  if (operation.status === 'cancelled' || operation.status === 'expired') {
    throw createAgentConfirmationStatusErrorLocal(operation.status, kind)
  }
  if (operation.status !== 'confirmed' && operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({ where: { id: operation.id }, data: { status: 'expired' } })
    throw createAgentConfirmationStatusErrorLocal('expired', kind)
  }
  if (operation.status !== 'confirmed') {
    throw createAgentConfirmationStatusErrorLocal(operation.status, kind)
  }
  if (operation.expiresAt && operation.expiresAt <= new Date()) {
    await prisma.agentOperation.update({ where: { id: operation.id }, data: { status: 'expired' } })
    throw createAgentConfirmationStatusErrorLocal('expired', kind)
  }
  await prisma.agentOperation.update({
    where: { id: operation.id },
    data: { status: 'executed', executedAt: new Date() },
  })
}

function createAgentConfirmationStatusErrorLocal(status: string, kind: 'delete' | 'batch') {
  const prefix = kind === 'delete' ? 'AGENT_DELETE' : 'AGENT_BATCH'
  const label = kind === 'delete' ? '删除' : '批量操作'
  if (status === 'cancelled') {
    return createHttpError(409, `用户已拒绝${label}确认，请重新发起请求`, `${prefix}_CONFIRMATION_CANCELLED`, { operationStatus: status, reason: 'user_cancelled', retryable: false })
  }
  if (status === 'expired') {
    return createHttpError(410, `${label}确认已过期，请重新发起请求`, `${prefix}_CONFIRMATION_EXPIRED`, { operationStatus: status, reason: 'expired', retryable: true })
  }
  return createHttpError(400, `${label}尚未确认，请等待用户确认后带 operationId 重试`, `${prefix}_NOT_CONFIRMED`, { operationStatus: status, reason: 'not_confirmed', retryable: true })
}

export async function markAgentOperationExecutedLocal(operationId: string | null | undefined) {
  if (!operationId) return
  await prisma.agentOperation.update({
    where: { id: operationId },
    data: { status: 'executed', executedAt: new Date() },
  })
}

export function parseAgentBatchPayload(value: string | null | undefined): { ids: string[], action?: string } {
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

export function sameIds(left: string[], right: string[]) {
  if (left.length !== right.length) return false
  const rightSet = new Set(right)
  return left.every((id) => rightSet.has(id))
}
