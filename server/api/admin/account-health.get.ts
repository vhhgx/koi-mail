import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { isMailSecretConfigured } from '../../utils/crypto'
import { listIdleWatchers } from '../../utils/idle-watchers'
import { getMailSchedulerState } from '../../utils/mail-scheduler'
import { prisma } from '../../utils/prisma'
import { getOAuthRedirectUri } from '../../utils/providers'
import { isDemoAccount } from '../../utils/real-mail'
import { listSyncRuns } from '../../utils/sync-registry'

function hasValue(value: unknown) {
  return typeof value === 'string' ? Boolean(value.trim()) : Boolean(value)
}

function mapStatus(issues: string[], lastLogStatus?: string | null) {
  if (issues.some((issue) => issue.includes('禁用') || issue.includes('未配置') || issue.includes('需要重新授权') || issue.includes('密钥'))) {
    return 'blocked'
  }
  if (issues.length || lastLogStatus === 'error') {
    return 'warning'
  }
  return 'healthy'
}

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const requestOrigin = getRequestURL(event).origin
  const scheduler = getMailSchedulerState()
  const watcherByAccount = new Map(listIdleWatchers().map((watcher) => [watcher.accountId, watcher]))
  const syncByAccount = new Map(listSyncRuns().map((run) => [run.accountId, run]))
  const mailSecretConfigured = isMailSecretConfigured()

  const accounts = await prisma.account.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    include: {
      syncLogs: {
        orderBy: { startedAt: 'desc' },
        take: 1,
      },
      syncCursors: {
        orderBy: { updatedAt: 'desc' },
        take: 5,
      },
      _count: {
        select: {
          emails: true,
          attachments: true,
        },
      },
    },
  })

  const retryCounts = await prisma.retryJob.groupBy({
    by: ['accountId', 'status'],
    where: {
      status: { in: ['pending', 'running', 'failed'] },
      accountId: { not: null },
    },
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
    const usesOAuth = account.authType === 'oauth'
    const oauthProvider = account.oauthProvider || account.provider
    const currentOAuthRedirectUri = usesOAuth && (oauthProvider === 'gmail' || oauthProvider === 'outlook')
      ? getOAuthRedirectUri(oauthProvider, requestOrigin)
      : null
    const authConfigured = usesOAuth ? hasValue(account.oauthRefreshToken) : hasValue(account.password)
    const imapConfigured = hasValue(account.host) && hasValue(account.port) && hasValue(account.username) && authConfigured
    const smtpConfigured = hasValue(account.smtpHost) && hasValue(account.smtpPort) && hasValue(account.smtpUsername || account.username) && authConfigured
    const demoAccount = isDemoAccount(account)
    const disabledAccount = account.status === 'disabled'
    const oauthRedirectUriMismatch = usesOAuth
      && Boolean(account.oauthRedirectUri)
      && Boolean(currentOAuthRedirectUri)
      && account.oauthRedirectUri !== currentOAuthRedirectUri
    const oauthNeedsReconnect = usesOAuth && (
      !authConfigured
      || /oauth reconnect required|invalid_grant|revoked|refresh token/i.test(account.lastError || '')
    )
    const issues = new Set<string>()

    if (demoAccount) issues.add('演示账号不会连接真实邮箱服务器')
    if (disabledAccount) issues.add('账号已禁用')
    if (!account.syncEnabled) issues.add('该邮箱已关闭同步')
    if (!imapConfigured) issues.add('IMAP 未完整配置')
    if (!smtpConfigured) issues.add('SMTP 未完整配置')
    if (usesOAuth && oauthNeedsReconnect) issues.add('OAuth 需要重新授权')
    if (oauthRedirectUriMismatch) issues.add('OAuth 回调地址与授权时不一致')
    if (process.env.DISABLE_MAIL_SCHEDULER === 'true' && account.syncEnabled) issues.add('环境变量已关闭定时同步')
    if (process.env.DISABLE_MAIL_IDLE_WATCHERS === 'true' && account.idleEnabled) issues.add('环境变量已关闭实时监听')
    if (!mailSecretConfigured) issues.add('MAIL_SECRET 使用开发或占位密钥')
    if (account.status === 'error' && account.lastError) issues.add(account.lastError)

    const lastLog = account.syncLogs[0] ?? null
    const retry = retryByAccount.get(account.id) ?? { pending: 0, running: 0, failed: 0 }
    if (retry.pending || retry.running || retry.failed) {
      issues.add(`重试队列积压 ${retry.pending + retry.running + retry.failed} 个`)
    }
    if (lastLog?.status === 'error' && lastLog.message) {
      issues.add(lastLog.message)
    }

    return {
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      provider: account.provider,
      authType: account.authType,
      status: account.status,
      imapConfigured,
      smtpConfigured,
      authConfigured,
      canSync: imapConfigured && account.syncEnabled && !demoAccount && !disabledAccount && !oauthNeedsReconnect,
      canSend: smtpConfigured && !demoAccount && !disabledAccount && !oauthNeedsReconnect,
      syncEnabled: account.syncEnabled,
      idleEnabled: account.idleEnabled,
      lastSyncAt: account.lastSyncAt,
      lastError: account.lastError,
      lastLog,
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
      oauth: {
        provider: usesOAuth ? oauthProvider : null,
        needsReconnect: oauthNeedsReconnect,
        reconnectUrl: usesOAuth ? `/api/oauth/${oauthProvider}/start?accountId=${encodeURIComponent(account.id)}` : null,
        redirectUriMismatch: oauthRedirectUriMismatch,
        savedRedirectUri: account.oauthRedirectUri,
        currentRedirectUri: currentOAuthRedirectUri,
        accessTokenExpiresAt: account.oauthExpiresAt,
      },
      healthStatus: mapStatus(Array.from(issues), lastLog?.status),
      issues: Array.from(issues),
    }
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.accountHealth.list',
    targetType: 'account',
    metadata: { count: rows.length },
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
})
