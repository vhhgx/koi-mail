import { requireUser } from '../../utils/auth'
import { serializeNotificationRule } from '../../utils/notifications'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const rules = await prisma.notificationRule.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
  })
  return { rules: rules.map(serializeNotificationRule) }
})
