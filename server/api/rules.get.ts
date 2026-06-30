import { requireUser } from '../utils/auth'
import { serializeRule } from '../utils/mail-rules'
import { prisma } from '../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const rules = await prisma.mailRule.findMany({
    where: { userId: user.id },
    include: { executions: { select: { id: true } } },
    orderBy: { createdAt: 'asc' },
  })

  return { rules: rules.map(serializeRule) }
})
