import { auditSuccess } from '../../utils/audit'
import { requireAccountPermission, requireUser } from '../../utils/auth'
import { normalizeNotificationRulePayload } from '../../utils/notification-validation'
import { serializeNotificationRule } from '../../utils/notifications'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const payload = normalizeNotificationRulePayload(await readBody(event))
  if (payload.accountId) {
    await requireAccountPermission(event, payload.accountId, 'canRead')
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

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'notificationRule.create',
    targetType: 'notificationRule',
    targetId: rule.id,
    accountId: rule.accountId,
  })

  return { rule: serializeNotificationRule(rule) }
})
