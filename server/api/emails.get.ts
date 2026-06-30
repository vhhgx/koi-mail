import { prisma } from '../utils/prisma'
import { mapEmailRecord } from '../utils/mail'
import { normalizeEmailListQuery } from '../utils/email-list-validation'
import { getAuthorizedAccountIds, requireAccountPermission, requireUser } from '../utils/auth'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const {
    accountId,
    dateFrom,
    dateTo,
    folder,
    from,
    agentTicketAssignee,
    agentTicketStatus,
    assignedOnly,
    hasAttachment,
    search,
    sort,
    subject,
    take,
    to,
    view,
  } = normalizeEmailListQuery(getQuery(event))

  if (view === 'history' && !accountId) {
    return { emails: [] }
  }

  if (accountId) {
    await requireAccountPermission(event, accountId, 'canRead')
  }

  const authorizedAccountIds = view === 'history'
    ? null
    : await getAuthorizedAccountIds(user, 'canRead')

  if (authorizedAccountIds && !authorizedAccountIds.length) {
    return { emails: [] }
  }

  const accountFilter = accountId
    ? { accountId }
    : authorizedAccountIds
      ? { accountId: { in: authorizedAccountIds } }
      : {}
  const viewFilter = view === 'new'
    ? { isNew: true, ...accountFilter }
    : view === 'all'
      ? { ...accountFilter }
      : view === 'starred'
        ? { isFlagged: true, ...accountFilter }
        : { accountId }
  const filters = [
    from ? { OR: [{ fromName: { contains: from } }, { fromAddress: { contains: from } }] } : null,
    to ? { to: { contains: to } } : null,
    subject ? { subject: { contains: subject } } : null,
    agentTicketStatus ? { agentTicketStatus } : null,
    agentTicketAssignee ? { agentTicketAssignee: { contains: agentTicketAssignee } } : null,
    assignedOnly ? { labelsJson: { contains: 'assigned-source:' } } : null,
    search
      ? {
          OR: [
            { subject: { contains: search } },
            { fromName: { contains: search } },
            { fromAddress: { contains: search } },
            { to: { contains: search } },
            { cc: { contains: search } },
            { snippet: { contains: search } },
          ],
        }
      : null,
  ].filter(Boolean)
  const orderBy = sort === 'sla_asc'
    ? [{ agentTicketSlaAt: 'asc' as const }, { date: 'desc' as const }, { uid: 'desc' as const }]
    : sort === 'sla_desc'
      ? [{ agentTicketSlaAt: 'desc' as const }, { date: 'desc' as const }, { uid: 'desc' as const }]
      : [{ date: 'desc' as const }, { uid: 'desc' as const }]

  const emails = await prisma.email.findMany({
    where: {
      ...viewFilter,
      ...(folder ? { folder } : {}),
      isDeleted: false,
      ...(typeof hasAttachment === 'boolean' ? { hasAttachment } : {}),
      ...(dateFrom || dateTo
        ? {
            date: {
              ...(dateFrom ? { gte: dateFrom } : {}),
              ...(dateTo ? { lte: dateTo } : {}),
            },
          }
        : {}),
      ...(filters.length ? { AND: filters } : {}),
    },
    orderBy,
    take,
    include: {
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })

  return {
    emails: emails.map((email) => ({
      ...mapEmailRecord(email),
      account: email.account,
    })),
  }
})
