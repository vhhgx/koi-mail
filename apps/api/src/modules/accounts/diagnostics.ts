import type Router from '@koa/router'
import { buildAccountDiagnostics } from './diagnostics-service.js'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { runAccountOpsBridge } from '../../bridges/accounts.js'
import { startIdleWatcher, stopIdleWatcher } from '../../../../../server/utils/idle-watchers.js'

export function registerAccountsDiagnostics(router: Router) {
  router.get('/api/accounts/:id/diagnostics', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canRead')

    const account = await prisma.account.findUnique({
      where: { id },
      include: {
        syncLogs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
        syncCursors: {
          orderBy: { updatedAt: 'desc' },
          take: 8,
        },
      },
    })
    if (!account) throw createHttpError(404, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND')

    ctx.body = buildAccountDiagnostics(ctx, account)
  })

  router.post('/api/accounts/:id/test', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canWrite')
    ctx.body = await runAccountOpsBridge('test', id)
  })

  router.post('/api/accounts/:id/smtp-test', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canWrite')
    ctx.body = await runAccountOpsBridge('smtp-test', id)
  })

  router.get('/api/accounts/:id/folders', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canRead')
    const forceRefresh = ctx.query.refresh === '1' || ctx.query.refresh === 'true'
    if (!forceRefresh) {
      const [account, cursors] = await Promise.all([
        prisma.account.findUnique({ where: { id }, select: { syncFoldersJson: true } }),
        prisma.syncCursor.findMany({ where: { accountId: id }, select: { folder: true } }),
      ])
      const savedPaths: string[] = (() => {
        try {
          const parsed = account?.syncFoldersJson ? JSON.parse(account.syncFoldersJson) : []
          return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === 'string' && p.trim().length > 0) : []
        } catch {
          return []
        }
      })()
      const pathSet = new Set<string>(['INBOX', ...savedPaths, ...cursors.map((c) => c.folder).filter(Boolean)])
      ctx.body = {
        folders: Array.from(pathSet).map((path) => ({ path, name: path, flags: [], source: 'cached' })),
        cached: true,
      }
      return
    }
    ctx.body = { folders: await runAccountOpsBridge('folders', id), cached: false }
  })

  router.get('/api/accounts/:id/logs', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canRead')
    const account = await prisma.account.findUnique({ where: { id }, select: { id: true } })
    if (!account) throw createHttpError(404, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND')
    ctx.body = { logs: await runAccountOpsBridge('logs', id) }
  })

  router.post('/api/accounts/:id/watcher/start', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canWrite')
    ctx.body = { watcher: await startIdleWatcher(id) }
  })

  router.post('/api/accounts/:id/watcher/stop', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    await requireAccountPermission(ctx, id, 'canWrite')
    ctx.body = { watcher: await stopIdleWatcher(id) }
  })
}
