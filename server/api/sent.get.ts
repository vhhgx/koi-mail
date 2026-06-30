import { prisma } from '../utils/prisma'
import { normalizeMessageListQuery } from '../utils/message-list-validation'
import { getAuthorizedAccountIds, requireAccountPermission, requireUser } from '../utils/auth'
import { attachmentRecordsToMetadata } from '../utils/attachments'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { accountId, take } = normalizeMessageListQuery(getQuery(event))
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canSend')

  if (accountId) {
    await requireAccountPermission(event, accountId, 'canSend')
  } else if (authorizedAccountIds && !authorizedAccountIds.length) {
    return { messages: [] }
  }

  const messages = await prisma.sentMessage.findMany({
    where: accountId ? { accountId } : authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {},
    orderBy: { sentAt: 'desc' },
    take,
    include: {
      attachments: true,
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
        },
      },
    },
  })

  return { messages: messages.map((message) => ({ ...message, attachments: attachmentRecordsToMetadata(message.attachments) })) }
})
