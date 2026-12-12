import type Router from '@koa/router'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { normalizeNotificationRulePayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { serializeNotificationLog, serializeNotificationRule } from '../../../../../server/utils/notifications.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerNotificationsRoutes(router: Router) {
  router.get('/api/notifications/rules', async (ctx) => {
    const user = await requireUser(ctx)
    const rules = await prisma.notificationRule.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
    })
    ctx.body = { rules: rules.map(serializeNotificationRule) }
  })

  router.post('/api/notifications/rules', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeNotificationRulePayload(ctx.request.body)
    if (payload.accountId) {
      await requireAccountPermission(ctx, payload.accountId, 'canRead')
    }

    const rule = await prisma.notificationRule.create({
      data: {
        userId: user.id,
        name: payload.name,
        status: payload.status,
        accountId: payload.accountId,
        fromContains: payload.fromContains,
        subjectContains: payload.subjectContains,
        keyword: payload.keyword,
        browserEnabled: payload.browserEnabled,
        webhookUrl: payload.webhookUrl,
      },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'notificationRule.create',
      targetType: 'notificationRule',
      targetId: rule.id,
      accountId: rule.accountId,
    })

    ctx.body = { rule: serializeNotificationRule(rule) }
  })

  router.patch('/api/notifications/rules/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '通知规则 ID 不能为空', 'NOTIFICATION_RULE_ID_REQUIRED')

    const existing = await prisma.notificationRule.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '通知规则不存在', 'NOTIFICATION_RULE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该通知规则的操作权限', 'NOTIFICATION_RULE_PERMISSION_REQUIRED')

    const payload = normalizeNotificationRulePayload(ctx.request.body)
    if (payload.accountId) {
      await requireAccountPermission(ctx, payload.accountId, 'canRead')
    }

    const rule = await prisma.notificationRule.update({
      where: { id },
      data: payload,
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'notificationRule.update',
      targetType: 'notificationRule',
      targetId: rule.id,
      accountId: rule.accountId,
    })

    ctx.body = { rule: serializeNotificationRule(rule) }
  })

  router.delete('/api/notifications/rules/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '通知规则 ID 不能为空', 'NOTIFICATION_RULE_ID_REQUIRED')

    const existing = await prisma.notificationRule.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '通知规则不存在', 'NOTIFICATION_RULE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该通知规则的操作权限', 'NOTIFICATION_RULE_PERMISSION_REQUIRED')

    await prisma.notificationRule.delete({ where: { id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'notificationRule.delete',
      targetType: 'notificationRule',
      targetId: id,
      accountId: existing.accountId,
    })

    ctx.body = { ok: true }
  })

  router.get('/api/notifications/logs', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
    if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = { logs: [] }
      return
    }

    const logs = await prisma.notificationLog.findMany({
      where: {
        userId: user.id,
        ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        rule: { select: { name: true } },
        email: { select: { subject: true, fromAddress: true } },
      },
    })

    ctx.body = { logs: logs.map(serializeNotificationLog) }
  })
}
