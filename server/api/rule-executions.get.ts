import { getAuthorizedAccountIds, requireUser } from '../utils/auth'
import { serializeRuleExecution } from '../utils/mail-rules'
import { prisma } from '../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  if (authorizedAccountIds && !authorizedAccountIds.length) return { executions: [] }

  const executions = await prisma.mailRuleExecution.findMany({
    where: {
      rule: { userId: user.id },
      ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
    },
    orderBy: { matchedAt: 'desc' },
    take: 100,
    include: {
      rule: { select: { name: true } },
      email: { select: { subject: true, fromAddress: true } },
    },
  })

  return { executions: executions.map(serializeRuleExecution) }
})
