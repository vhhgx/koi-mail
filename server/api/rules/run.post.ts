import { auditSuccess } from '../../utils/audit'
import { getAuthorizedAccountIds, requireUser } from '../../utils/auth'
import { applyRulesForMailbox } from '../../utils/mail-rules'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  const accountIds = authorizedAccountIds ?? (await prisma.account.findMany({ select: { id: true } })).map((account) => account.id)
  const result = await applyRulesForMailbox(user.id, accountIds)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'rule.run',
    targetType: 'mailRule',
    metadata: result,
  })

  return result
})
