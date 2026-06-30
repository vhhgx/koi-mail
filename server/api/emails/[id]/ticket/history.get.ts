import { requireEmailPermission } from '../../../../utils/auth'
import { prisma } from '../../../../utils/prisma'
import { createApiError } from '../../../../utils/route-errors'

const TICKET_ACTIONS = ['email.agent_ticket.update', 'email.agent_ticket.batch_update']

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  await requireEmailPermission(event, id, 'canRead')

  const logs = await prisma.auditLog.findMany({
    where: {
      action: { in: TICKET_ACTIONS },
      OR: [
        { targetId: id },
        { metadataJson: { contains: id } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })

  return {
    history: logs
      .filter((log) => log.action === 'email.agent_ticket.update' || metadataContainsEmailId(log.metadataJson, id))
      .map((log) => {
        const metadata = parseJson(log.metadataJson)
        return {
          id: log.id,
          action: log.action,
          actorType: log.actorType,
          actorId: log.actorId,
          actorEmail: log.actorEmail,
          status: log.status,
          createdAt: log.createdAt,
          previous: normalizeTicketSnapshot(metadata.previous),
          current: normalizeTicketSnapshot(metadata.current) ?? normalizeTicketSnapshot(metadata),
          batch: log.action === 'email.agent_ticket.batch_update',
          requestedCount: numberOrNull(metadata.requestedCount),
          successCount: numberOrNull(metadata.successCount),
          failureCount: numberOrNull(metadata.failureCount),
        }
      }),
  }
})

function metadataContainsEmailId(value: string, emailId: string) {
  const metadata = parseJson(value)
  return Array.isArray(metadata.emailIds) && metadata.emailIds.includes(emailId)
}

function parseJson(value: string) {
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function normalizeTicketSnapshot(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  return {
    status: typeof record.status === 'string' ? record.status : null,
    assignee: typeof record.assignee === 'string' ? record.assignee : null,
    hasNote: typeof record.hasNote === 'boolean' ? record.hasNote : null,
    hasClosedReason: typeof record.hasClosedReason === 'boolean' ? record.hasClosedReason : null,
    slaAt: typeof record.slaAt === 'string' ? record.slaAt : null,
  }
}

function numberOrNull(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
