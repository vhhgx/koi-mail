import type Koa from 'koa'
import type Router from '@koa/router'
import { buildAccountDiagnostics } from './diagnostics-service.js'
import { getAuthorizedAccountIds, mailboxScope } from '../../../../../server/utils/auth.js'
import { getKoaRequestOrigin } from '../../shared/origin.js'
import { getMailSchedulerState } from '../../../../../server/utils/mail-scheduler.js'
import { isMailSecretConfigured } from '../../../../../server/utils/crypto.js'
import { listIdleWatchers } from '../../../../../server/utils/idle-watchers.js'
import { listSyncRuns } from '../../../../../server/utils/sync-registry.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAccountsHealth(router: Router) {
  router.get('/api/admin/account-health', async (ctx) => {
    const user = await requireUser(ctx)
    const fullHealth = await buildAccountHealth(ctx)
    let health = fullHealth
    {
      const allowedIds = new Set(await getAuthorizedAccountIds(user, 'canRead') ?? [])
      const filteredAccounts = fullHealth.accounts.filter((account) => allowedIds.has(account.id))
      health = {
        ...fullHealth,
        accounts: filteredAccounts,
        summary: {
          ...fullHealth.summary,
          total: filteredAccounts.length,
          healthy: filteredAccounts.filter((account) => account.healthStatus === 'healthy').length,
          warning: filteredAccounts.filter((account) => account.healthStatus === 'warning').length,
          blocked: filteredAccounts.filter((account) => account.healthStatus === 'blocked').length,
        },
      }
    }
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.accountHealth.list',
      targetType: 'account',
      metadata: { count: health.accounts.length },
    })
    ctx.body = health
  })
}

async function buildAccountHealth(ctx: Koa.Context) {
  const requestOrigin = getKoaRequestOrigin(ctx)
  const scheduler = getMailSchedulerState()
  const syncByAccount = new Map(listSyncRuns().map((run) => [run.accountId, run]))
  const watcherByAccount = new Map(listIdleWatchers().map((watcher) => [watcher.accountId, watcher]))
  const mailSecretConfigured = isMailSecretConfigured()
  const accounts = await prisma.account.findMany({
    where: mailboxScope(await requireUser(ctx)),
    orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    include: {
      syncLogs: { orderBy: { startedAt: 'desc' }, take: 1 },
      syncCursors: { orderBy: { updatedAt: 'desc' }, take: 5 },
      _count: { select: { emails: true, attachments: true } },
    },
  })
  const retryCounts = await prisma.retryJob.groupBy({
    by: ['accountId', 'status'],
    where: { status: { in: ['pending', 'running', 'failed'] }, accountId: { not: null } },
    _count: { _all: true },
  })
  const retryByAccount = new Map<string, { pending: number, running: number, failed: number }>()
  for (const item of retryCounts) {
    if (!item.accountId) continue
    const current = retryByAccount.get(item.accountId) ?? { pending: 0, running: 0, failed: 0 }
    if (item.status === 'pending') current.pending = item._count._all
    if (item.status === 'running') current.running = item._count._all
    if (item.status === 'failed') current.failed = item._count._all
    retryByAccount.set(item.accountId, current)
  }
  const unreadCounts = await prisma.email.groupBy({
    by: ['accountId'],
    where: { isDeleted: false, isRead: false },
    _count: { _all: true },
  })
  const unreadByAccount = new Map(unreadCounts.map((item) => [item.accountId, item._count._all]))
  const rows = accounts.map((account) => {
    const diagnostics = buildAccountDiagnostics(ctx, { ...account, syncLogs: account.syncLogs, syncCursors: account.syncCursors })
    const retry = retryByAccount.get(account.id) ?? { pending: 0, running: 0, failed: 0 }
    const issues = [...diagnostics.issues]
    if (retry.pending || retry.running || retry.failed) issues.push(`重试队列积压 ${retry.pending + retry.running + retry.failed} 个`)
    if (diagnostics.lastLog?.status === 'error' && diagnostics.lastLog.message) issues.push(diagnostics.lastLog.message)
    const healthStatus = mapAccountHealthStatus(issues, diagnostics.lastLog?.status)
    return {
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      provider: account.provider,
      authType: account.authType,
      status: account.status,
      imapConfigured: diagnostics.imapConfigured,
      smtpConfigured: diagnostics.smtpConfigured,
      authConfigured: diagnostics.authConfigured,
      canSync: diagnostics.canSync,
      canSend: diagnostics.canSend,
      syncEnabled: account.syncEnabled,
      idleEnabled: account.idleEnabled,
      lastSyncAt: account.lastSyncAt,
      lastError: account.lastError,
      lastLog: diagnostics.lastLog,
      activeSync: syncByAccount.get(account.id) ?? null,
      watcher: watcherByAccount.get(account.id) ?? null,
      retry,
      counts: {
        total: account._count.emails,
        unread: unreadByAccount.get(account.id) ?? 0,
        attachments: account._count.attachments,
      },
      syncCursors: account.syncCursors.map((cursor) => ({
        folder: cursor.folder,
        lastUid: cursor.lastUid,
        lastSyncedAt: cursor.lastSyncedAt,
      })),
      oauth: diagnostics.oauth,
      healthStatus,
      issues,
      requestOrigin,
    }
  })
  return {
    summary: {
      total: rows.length,
      healthy: rows.filter((row) => row.healthStatus === 'healthy').length,
      warning: rows.filter((row) => row.healthStatus === 'warning').length,
      blocked: rows.filter((row) => row.healthStatus === 'blocked').length,
      scheduler,
      mailSecretConfigured,
      idleWatchersDisabled: process.env.DISABLE_MAIL_IDLE_WATCHERS === 'true',
    },
    accounts: rows,
  }
}

function mapAccountHealthStatus(issues: string[], lastLogStatus?: string | null) {
  if (issues.some((issue) => issue.includes('禁用') || issue.includes('missing') || issue.includes('缺失') || issue.includes('需要重新授权') || issue.includes('密钥'))) {
    return 'blocked'
  }
  if (issues.length || lastLogStatus === 'error') return 'warning'
  return 'healthy'
}
