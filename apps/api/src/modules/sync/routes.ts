import type Router from '@koa/router'
import { asOptionalRecord, normalizeOptionalId } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { getMailSchedulerState } from '../../../../../server/utils/mail-scheduler.js'
import { listIdleWatchers } from '../../../../../server/utils/idle-watchers.js'
import { listSyncRuns } from '../../../../../server/utils/sync-registry.js'
import { normalizeMailboxFolder } from '../emails/validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireAdmin, requireUser } from '../../shared/session.js'
import { runSyncBridge } from '../../bridges/sync.js'
import { toFolderItem } from './folders.js'

export function registerSyncRoutes(router: Router) {
  router.get('/api/scheduler', async (ctx) => {
    await requireAdmin(ctx)
    ctx.body = { scheduler: getMailSchedulerState() }
  })

  router.get('/api/folders', async (ctx) => {
    const user = await requireUser(ctx)
    const accountId = normalizeOptionalId(ctx.query.accountId, 'accountId')
    if (accountId) {
      await requireAccountPermission(ctx, accountId, 'canRead')
    }

    const authorizedAccountIds = accountId
      ? null
      : await getAuthorizedAccountIds(user, 'canRead')

    if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = { folders: [] }
      return
    }

    const folders = await prisma.email.findMany({
      where: {
        ...(accountId
          ? { accountId }
          : authorizedAccountIds
            ? { accountId: { in: authorizedAccountIds } }
            : {}),
        isDeleted: false,
      },
      distinct: ['folder'],
      orderBy: { folder: 'asc' },
      select: { folder: true },
    })

    ctx.body = { folders: folders.map(toFolderItem) }
  })

  router.get('/api/watchers', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user)
    const allWatchers = listIdleWatchers()
    const watchers = authorizedAccountIds
      ? allWatchers.filter((w) => authorizedAccountIds.includes(w.accountId))
      : allWatchers
    ctx.body = { watchers }
  })

  router.get('/api/sync-runs', async (ctx) => {
    const actor = await requireAdmin(ctx)
    const accountId = normalizeOptionalId(ctx.query.accountId, 'accountId')
    const ids = new Set(await getAuthorizedAccountIds(actor))
    ctx.body = { runs: listSyncRuns(accountId).filter(run => ids.has(run.accountId)) }
  })

  router.post('/api/sync', async (ctx) => {
    const actor = await requireAdmin(ctx)
    ctx.body = { results: await runSyncBridge(['all', actor.id]) }
  })

  router.post('/api/accounts/:id/sync', async (ctx) => {
    await requireAdmin(ctx)
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    }

    const body = asOptionalRecord(ctx.request.body)
    const rawFolder = typeof body.folder !== 'undefined' ? body.folder : ctx.query.folder
    await requireAccountPermission(ctx, id, 'canWrite')
    const args = ['account', id]
    if (typeof rawFolder !== 'undefined') {
      args.push(normalizeMailboxFolder(rawFolder))
    }

    ctx.body = await runSyncBridge(args)
  })
}
