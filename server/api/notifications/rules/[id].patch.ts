import { auditSuccess } from '../../../utils/audit'
import { requireAccountPermission, requireUser } from '../../../utils/auth'
import { normalizeNotificationRulePatchPayload } from '../../../utils/notification-validation'
import { serializeNotificationRule } from '../../../utils/notifications'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createApiError(400, 'NOTIFICATION_RULE_ID_REQUIRED', '通知规则 ID 不能为空')

  const existing = await prisma.notificationRule.findUnique({ where: { id } })
  if (!existing) throw createApiError(404, 'NOTIFICATION_RULE_NOT_FOUND', '通知规则不存在')
  if (existing.userId !== user.id) throw createApiError(403, 'NOTIFICATION_RULE_PERMISSION_REQUIRED', '没有该通知规则的操作权限')

  const payload = normalizeNotificationRulePatchPayload(await readBody(event))
  if (payload.accountId) {
    await requireAccountPermission(event, payload.accountId, 'canRead')
  }

  const rule = await prisma.notificationRule.update({
    where: { id },
    data: payload,
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'notificationRule.update',
    targetType: 'notificationRule',
    targetId: rule.id,
    accountId: rule.accountId,
  })

  return { rule: serializeNotificationRule(rule) }
})
