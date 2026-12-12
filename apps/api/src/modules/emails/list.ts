import type Router from '@koa/router'
import { prisma } from '../../../../../server/utils/prisma.js'
import { mapEmailRecord } from './serializer.js'
import { emailQuery } from './query.js'

export function registerEmailsList(router: Router) {
  router.get('/api/emails', async (ctx) => {
    const scope = await emailQuery(ctx, 'messages')
    if (!scope) {
      ctx.body = { emails: [], hasMore: false, nextOffset: 0 }
      return
    }
    const { query, where: emailWhere } = scope
    const orderBy = query.sort === 'sla_asc'
      ? [{ agentTicketSlaAt: 'asc' as const }, { date: 'desc' as const }, { uid: 'desc' as const }]
      : query.sort === 'sla_desc'
        ? [{ agentTicketSlaAt: 'desc' as const }, { date: 'desc' as const }, { uid: 'desc' as const }]
        : [{ date: 'desc' as const }, { uid: 'desc' as const }]

    const fetchedEmails = await prisma.email.findMany({
      where: emailWhere,
      orderBy,
      skip: query.offset,
      take: query.take + 1,
      select: {
        id: true,
        accountId: true,
        messageId: true,
        inReplyTo: true,
        referencesJson: true,
        uid: true,
        folder: true,
        subject: true,
        fromName: true,
        fromAddress: true,
        to: true,
        cc: true,
        date: true,
        isRead: true,
        isNew: true,
        isFlagged: true,
        isDeleted: true,
        labelsJson: true,
        hasAttachment: true,
        snippet: true,
        agentTicketStatus: true,
        agentTicketAssignee: true,
        agentTicketNote: true,
        agentTicketClosedReason: true,
        agentTicketSlaAt: true,
        createdAt: true,
        updatedAt: true,
        account: {
          select: {
            id: true,
            email: true,
            provider: true,
            displayName: true,
            alias: true,
            color: true,
            host: true,
            isAgentDedicated: true,
          },
        },
      },
    })

    const hasMore = fetchedEmails.length > query.take
    const emails = hasMore ? fetchedEmails.slice(0, query.take) : fetchedEmails

    ctx.body = {
      emails: emails.map((email) => ({
        ...mapEmailRecord(email),
        account: email.account,
      })),
      hasMore,
      nextOffset: query.offset + emails.length,
    }
  })

  router.get('/api/emails/senders', async (ctx) => {
    const scope = await emailQuery(ctx, 'senders')
    if (!scope) {
      ctx.body = { senders: [] }
      return
    }
    const rows = await prisma.email.findMany({
      where: scope.where,
      orderBy: [{ date: 'desc' }, { uid: 'desc' }],
      take: 1000,
      select: {
        id: true,
        fromAddress: true,
        fromName: true,
        subject: true,
        snippet: true,
        date: true,
        isRead: true,
      },
    })

    const grouped = new Map<string, {
      fromAddress: string
      fromName: string | null
      totalCount: number
      unreadCount: number
      latestDate: string
      latestSubject: string
      latestSnippet: string | null
      latestEmailId: string
    }>()

    for (const row of rows) {
      const key = (row.fromAddress || '').trim().toLowerCase()
      if (!key) continue
      const existing = grouped.get(key)
      if (!existing) {
        grouped.set(key, {
          fromAddress: row.fromAddress,
          fromName: row.fromName,
          totalCount: 1,
          unreadCount: row.isRead ? 0 : 1,
          latestDate: row.date.toISOString(),
          latestSubject: row.subject || '(无主题)',
          latestSnippet: row.snippet,
          latestEmailId: row.id,
        })
      } else {
        existing.totalCount += 1
        if (!row.isRead) existing.unreadCount += 1
        if (!existing.fromName && row.fromName) existing.fromName = row.fromName
      }
    }

    ctx.body = { senders: [...grouped.values()] }
  })
}
