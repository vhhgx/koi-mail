import type Router from '@koa/router'
import { buildAdminAccess, buildSharedAccess } from './service.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { serializeAccount } from '../../../../../server/utils/real-mail.js'

export function registerAccountsRoutes(router: Router) {
  router.get('/api/accounts', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user)
    const accounts = await prisma.account.findMany({
      where: authorizedAccountIds ? { id: { in: authorizedAccountIds } } : {},
      orderBy: { createdAt: 'asc' },
    })

    const writable = new Set(await getAuthorizedAccountIds(user, 'canWrite'))
    const sendable = new Set(await getAuthorizedAccountIds(user, 'canSend'))
    const accountStats = await Promise.all(accounts.map(async (account) => ({
      ...serializeAccount(account),
      ...(account.ownerUserId === user.id && user.role !== 'admin' ? { adminVisible: account.adminVisible } : {}),
      access: {
        ...(user.role === 'admin' ? buildAdminAccess() : buildSharedAccess()),
        canWrite: writable.has(account.id),
        canSend: sendable.has(account.id),
        canDelete: user.role === 'admin' && !account.ownerUserId,
      },
      agentAuthorizations: [],
      unreadCount: await prisma.email.count({
        where: {
          accountId: account.id,
          isDeleted: false,
          isRead: false,
        },
      }),
      totalCount: await prisma.email.count({
        where: {
          accountId: account.id,
          isDeleted: false,
        },
      }),
    })))

    ctx.body = {
      accounts: accountStats,
    }
  })
}
