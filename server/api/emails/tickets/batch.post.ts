import { normalizeBatchEmailIds } from '../../../utils/email-batch'
import { requireEmailPermission, requireUser } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { deserializeLabels } from '../../../utils/mail'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

const TICKET_STATUSES = new Set(['open', 'in_progress', 'waiting', 'closed'])

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)
  const ids = normalizeBatchEmailIds(body?.ids)
  const payload = normalizeBatchTicketPayload(body)

  for (const id of ids) {
    await requireEmailPermission(event, id, 'canWrite')
  }

  const results: Array<{ id: string, ok: boolean, error?: string }> = []

  for (const id of ids) {
    try {
      const email = await prisma.email.findUnique({
        where: { id },
        include: {
          account: {
            select: { isAgentDedicated: true },
          },
        },
      })

      if (!email) {
        throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
      }

      const labels = deserializeLabels(email.labelsJson)
      const isAssignedCopy = labels.includes('Agent Assigned') || labels.some((label) => label.startsWith('assigned-source:'))
      if (!email.account.isAgentDedicated && !isAssignedCopy) {
        throw createApiError(400, 'AGENT_TICKET_EMAIL_REQUIRED', '只有专属 Agent 邮箱或已分派邮件可以批量更新处理状态')
      }

      await prisma.email.update({
        where: { id },
        data: {
          agentTicketStatus: payload.status,
          ...(typeof payload.assignee !== 'undefined' ? { agentTicketAssignee: payload.assignee } : {}),
          ...(typeof payload.slaAt !== 'undefined' ? { agentTicketSlaAt: payload.slaAt } : {}),
          agentTicketClosedReason: payload.status === 'closed' ? payload.closedReason : null,
        },
      })

      results.push({ id, ok: true })
    } catch (error) {
      results.push({
        id,
        ok: false,
        error: error instanceof Error ? error.message : '批量处理状态更新失败',
      })
    }
  }

  const response = {
    ok: results.every((result) => result.ok),
    successCount: results.filter((result) => result.ok).length,
    failureCount: results.filter((result) => !result.ok).length,
    results,
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'email.agent_ticket.batch_update',
    targetType: 'email',
    metadata: {
      requestedCount: ids.length,
      successCount: response.successCount,
      failureCount: response.failureCount,
      emailIds: ids,
      successEmailIds: results.filter((result) => result.ok).map((result) => result.id),
      failureEmailIds: results.filter((result) => !result.ok).map((result) => result.id),
      status: payload.status,
      assignee: payload.assignee,
      hasClosedReason: Boolean(payload.closedReason),
      slaAt: payload.slaAt?.toISOString() ?? null,
    },
  })

  return response
})

function normalizeBatchTicketPayload(input: unknown) {
  if (!input || typeof input !== 'object') {
    throw createApiError(400, 'TICKET_PAYLOAD_INVALID', '批量处理状态更新内容不正确')
  }

  const record = input as Record<string, unknown>
  const status = normalizeStatus(record.status)
  const closedReason = normalizeOptionalText(record.closedReason, 'closedReason', 500)
  if (status === 'closed' && !closedReason) {
    throw createApiError(400, 'TICKET_CLOSED_REASON_REQUIRED', '批量关闭时需要填写关闭原因')
  }

  return {
    status,
    assignee: typeof record.assignee === 'undefined'
      ? undefined
      : normalizeOptionalText(record.assignee, 'assignee', 120),
    closedReason,
    slaAt: typeof record.slaAt === 'undefined'
      ? undefined
      : normalizeOptionalDate(record.slaAt),
  }
}

function normalizeStatus(value: unknown) {
  if (typeof value !== 'string' || !TICKET_STATUSES.has(value)) {
    throw createApiError(400, 'TICKET_STATUS_INVALID', '处理状态不正确')
  }
  return value as 'open' | 'in_progress' | 'waiting' | 'closed'
}

function normalizeOptionalText(value: unknown, field: string, maxLength: number) {
  if (typeof value === 'undefined' || value === null) return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 不正确`, { field })
  }

  const normalized = value.trim()
  if (!normalized) return null
  if (normalized.length > maxLength || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(normalized)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 不正确`, { field, maxLength })
  }
  return normalized
}

function normalizeOptionalDate(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', 'slaAt 不正确', { field: 'slaAt' })
  }

  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    throw createApiError(400, 'FIELD_INVALID', 'slaAt 不正确', { field: 'slaAt' })
  }
  return date
}
