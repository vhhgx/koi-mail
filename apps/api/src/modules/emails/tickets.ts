import type Router from '@koa/router'
import {
  assertTicketEmail,
  metadataContainsEmailId,
  normalizeBatchTicketPayload,
  normalizeTicketPayload,
  normalizeTicketSnapshot,
  numberOrNull,
  ticketSnapshot,
} from './ticket-history.js'
import { asRecord, parseJsonObject } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { mapEmailRecord } from './serializer.js'
import { normalizeBatchEmailIds } from './batch-actions.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireEmailPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerEmailsTickets(router: Router) {
  router.patch('/api/emails/:id/ticket', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    const { user } = await requireEmailPermission(ctx, id, 'canWrite')
    const payload = normalizeTicketPayload(ctx.request.body)
    const existing = await prisma.email.findUnique({
      where: { id },
      include: { account: { select: { id: true, email: true, provider: true, displayName: true, isAgentDedicated: true } } },
    })
    if (!existing) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    assertTicketEmail(existing)
    const updated = await prisma.email.update({
      where: { id },
      data: {
        agentTicketStatus: payload.status,
        agentTicketAssignee: payload.assignee,
        agentTicketNote: payload.note,
        agentTicketClosedReason: payload.status === 'closed' ? payload.closedReason : null,
        agentTicketSlaAt: payload.slaAt,
      },
      include: {
        attachments: true,
        account: { select: { id: true, email: true, provider: true, displayName: true, isAgentDedicated: true } },
      },
    })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.agent_ticket.update',
      targetType: 'email',
      targetId: id,
      accountId: updated.accountId,
      metadata: {
        previous: ticketSnapshot(existing),
        current: ticketSnapshot(updated),
        ...ticketSnapshot(updated),
      },
    })
    ctx.body = { email: { ...mapEmailRecord(updated), account: updated.account } }
  })

  router.get('/api/emails/:id/ticket/history', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    await requireEmailPermission(ctx, id, 'canRead')
    const logs = await prisma.auditLog.findMany({
      where: {
        action: { in: ['email.agent_ticket.update', 'email.agent_ticket.batch_update'] },
        OR: [{ targetId: id }, { metadataJson: { contains: id } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    ctx.body = {
      history: logs
        .filter((log) => log.action === 'email.agent_ticket.update' || metadataContainsEmailId(log.metadataJson, id))
        .map((log) => {
          const metadata = parseJsonObject(log.metadataJson)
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

  router.post('/api/emails/tickets/batch', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const ids = normalizeBatchEmailIds(body.ids)
    const payload = normalizeBatchTicketPayload(body)
    for (const id of ids) await requireEmailPermission(ctx, id, 'canWrite')
    const results: Array<{ id: string, ok: boolean, error?: string }> = []
    for (const id of ids) {
      try {
        const email = await prisma.email.findUnique({
          where: { id },
          include: { account: { select: { isAgentDedicated: true } } },
        })
        if (!email) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
        assertTicketEmail(email)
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
        results.push({ id, ok: false, error: error instanceof Error ? error.message : '批量处理状态更新失败' })
      }
    }
    const response = {
      ok: results.every((result) => result.ok),
      successCount: results.filter((result) => result.ok).length,
      failureCount: results.filter((result) => !result.ok).length,
      results,
    }
    await writeAuditLog(ctx, {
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
    ctx.body = response
  })
}
