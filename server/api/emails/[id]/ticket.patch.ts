import { prisma } from '../../../utils/prisma'
import { deserializeLabels, mapEmailRecord } from '../../../utils/mail'
import { requireEmailPermission } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { createApiError } from '../../../utils/route-errors'

const TICKET_STATUSES = new Set(['open', 'in_progress', 'waiting', 'closed'])

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { user } = await requireEmailPermission(event, id, 'canWrite')
  const body = normalizeTicketPayload(await readBody(event))

  const existing = await prisma.email.findUnique({
    where: { id },
    include: {
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })

  if (!existing) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const labels = deserializeLabels(existing.labelsJson)
  const isAssignedCopy = labels.includes('Agent Assigned') || labels.some((label) => label.startsWith('assigned-source:'))
  if (!existing.account.isAgentDedicated && !isAssignedCopy) {
    throw createApiError(400, 'AGENT_TICKET_EMAIL_REQUIRED', '只有专属 Agent 邮箱或已分派邮件可以更新处理状态')
  }

  const updated = await prisma.email.update({
    where: { id },
    data: {
      agentTicketStatus: body.status,
      agentTicketAssignee: body.assignee,
      agentTicketNote: body.note,
      agentTicketClosedReason: body.status === 'closed' ? body.closedReason : null,
      agentTicketSlaAt: body.slaAt,
    },
    include: {
      attachments: true,
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'email.agent_ticket.update',
    targetType: 'email',
    targetId: id,
    accountId: updated.accountId,
    metadata: {
      previous: {
        status: existing.agentTicketStatus,
        assignee: existing.agentTicketAssignee,
        hasNote: Boolean(existing.agentTicketNote),
        hasClosedReason: Boolean(existing.agentTicketClosedReason),
        slaAt: existing.agentTicketSlaAt?.toISOString() ?? null,
      },
      current: {
        status: updated.agentTicketStatus,
        assignee: updated.agentTicketAssignee,
        hasNote: Boolean(updated.agentTicketNote),
        hasClosedReason: Boolean(updated.agentTicketClosedReason),
        slaAt: updated.agentTicketSlaAt?.toISOString() ?? null,
      },
      status: updated.agentTicketStatus,
      assignee: updated.agentTicketAssignee,
      hasNote: Boolean(updated.agentTicketNote),
      hasClosedReason: Boolean(updated.agentTicketClosedReason),
      slaAt: updated.agentTicketSlaAt?.toISOString() ?? null,
    },
  })

  return {
    email: {
      ...mapEmailRecord(updated),
      account: updated.account,
    },
  }
})

function normalizeTicketPayload(input: unknown) {
  if (!input || typeof input !== 'object') {
    throw createApiError(400, 'TICKET_PAYLOAD_INVALID', '工单更新内容不正确')
  }

  const record = input as Record<string, unknown>
  const status = normalizeStatus(record.status)
  const closedReason = normalizeOptionalText(record.closedReason, 'closedReason', 500)

  if (status === 'closed' && !closedReason) {
    throw createApiError(400, 'TICKET_CLOSED_REASON_REQUIRED', '关闭工单时需要填写关闭原因')
  }

  return {
    status,
    assignee: normalizeOptionalText(record.assignee, 'assignee', 120),
    note: normalizeOptionalText(record.note, 'note', 4000),
    closedReason,
    slaAt: normalizeOptionalDate(record.slaAt),
  }
}

function normalizeStatus(value: unknown) {
  if (typeof value !== 'string' || !TICKET_STATUSES.has(value)) {
    throw createApiError(400, 'TICKET_STATUS_INVALID', '工单状态不正确')
  }
  return value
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
