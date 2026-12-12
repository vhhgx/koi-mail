import { prisma } from '../server/utils/prisma'
import { getAuthorizedAccountIds } from '../server/utils/auth'
import { applyRulesForMailbox } from '../server/utils/mail-rules'

const [, , userId] = process.argv

try {
  if (!userId) {
    console.error('User id is required')
    process.exit(2)
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      displayName: true,
      role: true,
      status: true,
    },
  })
  if (!user) {
    console.error('User not found')
    process.exit(2)
  }

  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canWrite')
  const accountIds = authorizedAccountIds ?? (await prisma.account.findMany({ select: { id: true } })).map((account) => account.id)
  console.log(JSON.stringify(await applyRulesForMailbox(user.id, accountIds)))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
