import { prisma } from '../utils/prisma'
import { getAuthorizedAccountIds, requireAccountPermission, requireUser } from '../utils/auth'
import { buildSentMessageWhere, normalizeSentMessageFilters, sentMessageInclude, serializeSentMessages } from '../utils/sent-messages'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const filters = normalizeSentMessageFilters(getQuery(event))
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canSend')

  if (filters.accountId) {
    await requireAccountPermission(event, filters.accountId, 'canSend')
  } else if (authorizedAccountIds && !authorizedAccountIds.length) {
    return { messages: [] }
  }

  const messages = await prisma.sentMessage.findMany({
    where: buildSentMessageWhere(filters, authorizedAccountIds),
    orderBy: { sentAt: 'desc' },
    take: filters.take,
    include: sentMessageInclude,
  })

  return { messages: await serializeSentMessages(messages) }
})
