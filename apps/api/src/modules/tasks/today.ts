import type Router from '@koa/router'
import { deserializeStringArray } from '../../shared/request.js'
import { extractVerificationCode } from '../emails/analysis.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'

export function registerTasksToday(router: Router) {
  router.get('/api/today', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
    if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = {
        verificationCodes: [],
        newEmails: [],
        todayEmails: [],
        starredEmails: [],
        dueSnoozedEmails: [],
        pendingFollowUps: [],
        todayTasks: [],
        todayEvents: [],
        stats: {
          newCount: 0,
          todayCount: 0,
          unreadTodayCount: 0,
          starredCount: 0,
          codeCount: 0,
          taskCount: 0,
          eventCount: 0,
          followUpCount: 0,
        },
      }
      return
    }

    const accountFilter = authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000)

    const selectFields = {
      id: true,
      accountId: true,
      subject: true,
      fromName: true,
      fromAddress: true,
      date: true,
      isRead: true,
      isNew: true,
      isFlagged: true,
      hasAttachment: true,
      snippet: true,
      bodyText: true,
      account: {
        select: { id: true, email: true, alias: true, color: true, provider: true, host: true },
      },
    } as const

    const [recentForCodes, newRows, todayRows, starredRows] = await Promise.all([
      prisma.email.findMany({
        where: { ...accountFilter, isDeleted: false, date: { gte: sixtyMinutesAgo } },
        orderBy: [{ date: 'desc' }],
        take: 40,
        select: selectFields,
      }),
      prisma.email.findMany({
        where: { ...accountFilter, isDeleted: false, isNew: true },
        orderBy: [{ date: 'desc' }],
        take: 80,
        select: selectFields,
      }),
      prisma.email.findMany({
        where: { ...accountFilter, isDeleted: false, date: { gte: startOfToday } },
        orderBy: [{ date: 'desc' }],
        take: 50,
        select: selectFields,
      }),
      prisma.email.findMany({
        where: { ...accountFilter, isDeleted: false, isFlagged: true },
        orderBy: [{ date: 'desc' }],
        take: 30,
        select: selectFields,
      }),
    ])

    const verificationCodes = recentForCodes
      .map((email) => {
        const code = extractVerificationCode(email.subject || '', email.bodyText || email.snippet || '')
        if (!code) return null
        return {
          emailId: email.id,
          accountId: email.accountId,
          code,
          subject: email.subject,
          fromName: email.fromName,
          fromAddress: email.fromAddress,
          date: email.date,
          isRead: email.isRead,
          account: email.account,
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))

    const stripBody = <T extends { bodyText?: string | null }>(rows: T[]) =>
      rows.map(({ bodyText: _bodyText, ...rest }) => rest)

    const newEmails = stripBody(newRows)
    const todayEmails = stripBody(todayRows)
    const starredEmails = stripBody(starredRows)

    const now = new Date()
    const endOfToday = new Date()
    endOfToday.setHours(23, 59, 59, 999)

    const [dueSnoozedRows, pendingFollowUps, todayTasks, todayEvents] = await Promise.all([
      prisma.email.findMany({
        where: { ...accountFilter, isDeleted: false, snoozedUntil: { lte: now } },
        orderBy: [{ snoozedUntil: 'desc' }],
        take: 20,
        select: selectFields,
      }),
      prisma.sentMessage.findMany({
        where: {
          ...accountFilter,
          status: { in: ['sent', 'sent-local'] },
          followUpStatus: 'pending',
          followUpAt: { lte: now },
        },
        orderBy: [{ followUpAt: 'asc' }],
        take: 20,
        select: {
          id: true,
          accountId: true,
          to: true,
          subject: true,
          sentAt: true,
          followUpAt: true,
          account: { select: { id: true, email: true, alias: true, color: true, provider: true } },
        },
      }),
      prisma.mailTask.findMany({
        where: { userId: user.id, status: 'pending' },
        orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
        take: 10,
      }),
      prisma.mailEvent.findMany({
        where: { userId: user.id, startAt: { gte: startOfToday, lte: new Date(endOfToday.getTime() + 7 * 24 * 60 * 60 * 1000) } },
        orderBy: [{ startAt: 'asc' }],
        take: 8,
      }),
    ])

    const dueSnoozedEmails = stripBody(dueSnoozedRows)

    ctx.body = {
      verificationCodes,
      newEmails,
      todayEmails,
      starredEmails,
      dueSnoozedEmails,
      pendingFollowUps,
      todayTasks,
      todayEvents: todayEvents.map((ev) => ({ ...ev, attendees: deserializeStringArray(ev.attendeesJson) })),
      stats: {
        newCount: newEmails.length,
        todayCount: todayEmails.length,
        unreadTodayCount: todayEmails.filter((item) => !item.isRead).length,
        starredCount: starredEmails.length,
        codeCount: verificationCodes.length,
        taskCount: todayTasks.length,
        eventCount: todayEvents.length,
        followUpCount: pendingFollowUps.length,
      },
    }
  })
}
