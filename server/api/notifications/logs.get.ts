import { getAuthorizedAccountIds, requireUser } from '../../utils/auth'
import { serializeNotificationLog } from '../../utils/notifications'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  if (authorizedAccountIds && !authorizedAccountIds.length) return { logs: [] }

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

  return { logs: logs.map(serializeNotificationLog) }
})
