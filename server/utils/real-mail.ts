import type { Account, Prisma } from '@prisma/client'
import type { SentMessageInfo } from 'nodemailer'
import { randomUUID } from 'node:crypto'
import { partialDeliveryWarning, smtpRecipients } from './smtp-recipients.js'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import nodemailer from 'nodemailer'
import { prisma } from './prisma.js'
import { decryptSecret, encryptSecret } from './crypto.js'
import { getOAuthRedirectUri, providerDefaults } from './providers.js'
import { normalizeMailboxFolder } from './email-update-validation.js'
import { finishSyncRun, tryStartSyncRun } from './sync-registry.js'
import { extractCidImages, extractRemoteImages } from './email-images.js'
import {
  attachmentRecordsToOutgoing,
  prepareIncomingAttachments,
  replaceEmailAttachments,
  prepareSentAttachmentRecords,
  MAX_INCOMING_MESSAGE_BYTES,
  type OutgoingAttachment,
} from './attachments.js'
import { assertMailboxAccess } from './auth.js'
import { enqueueRetryJob } from './retry-queue.js'
import { getCachedSystemSettings } from './system-settings.js'
import { applyRulesForEmail } from './mail-rules.js'
import { triggerNotificationsForEmail } from './notifications.js'
import { createApiError } from './route-errors.js'
import { createSentMessageAttempt } from './sent-messages.js'
import { normalizeMailHost } from './mail-host.js'

type AccountInput = {
  email: string
  displayName?: string
  alias?: string
  color?: string
  provider?: string
  authType?: string
  host?: string
  port?: number
  tls?: boolean
  username?: string
  password?: string
  smtpHost?: string
  smtpPort?: number
  smtpTls?: boolean
  smtpUsername?: string
  syncEnabled?: boolean
  idleEnabled?: boolean
}

type RemoteMailboxFolder = {
  path: string
  name?: string
  delimiter?: string
  flags?: Iterable<string>
  specialUse?: string
}

export function isDemoAccount(account: Pick<Account, 'status' | 'password'>) {
  return account.status === 'demo' || account.password === 'encrypted-demo-token'
}

export function serializeAccount(account: Account) {
  return {
    id: account.id,
    email: account.email,
    provider: account.provider,
    displayName: account.displayName,
    alias: account.alias,
    color: account.color,
    authType: account.authType,
    status: account.status,
    lastError: account.lastError,
    host: account.host,
    port: account.port,
    tls: account.tls,
    username: account.username,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpTls: account.smtpTls,
    smtpUsername: account.smtpUsername,
    syncEnabled: account.syncEnabled,
    idleEnabled: account.idleEnabled,
    syncFolders: storedSyncFolders(account.syncFoldersJson),
    syncInitialDays: account.syncInitialDays,
    syncSpecialFolders: account.syncSpecialFolders,
    syncIntervalMs: account.syncIntervalMs,
    syncMaxMessages: account.syncMaxMessages,
    syncMaxBodyChars: account.syncMaxBodyChars,
    lastSyncAt: account.lastSyncAt,
    isAgentDedicated: account.isAgentDedicated,
    defaultAgentAppId: account.defaultAgentAppId,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  }
}

// API responses expose the stored list. Only the sync worker needs a fallback.
function storedSyncFolders(value: string | null | undefined): string[] {
  try {
    const folders = JSON.parse(value || '[]')
    return Array.isArray(folders) ? folders.filter((folder): folder is string => typeof folder === 'string') : []
  } catch {
    return []
  }
}

export function parseSyncFolders(value: string | null | undefined) {
  const folders = storedSyncFolders(value).filter(folder => folder.trim())
  return folders.length ? [...new Set(folders)] : ['INBOX']
}

export function serializeAgentAccount(account: Pick<Account, 'id' | 'email' | 'provider' | 'displayName' | 'status'>) {
  return {
    id: account.id,
    email: account.email,
    provider: account.provider,
    displayName: account.displayName,
    status: account.status,
  }
}

export async function createPasswordAccount(input: AccountInput, ownerUserId: string | null = null, adminVisible = false) {
  const provider = input.provider || 'custom'
  const defaults = provider === 'gmail' || provider === 'outlook'
    ? providerDefaults[provider]
    : null
  const existing = await prisma.account.findUnique({
    where: { email: input.email },
    select: { id: true, ownerUserId: true },
  })
  if (existing && existing.ownerUserId !== ownerUserId) {
    throw createApiError(409, 'ACCOUNT_ALREADY_OWNED', '该邮箱无法重复绑定')
  }
  const accountData = {
    displayName: input.displayName,
    alias: input.alias ?? null,
    color: input.color ?? null,
    provider,
    authType: input.authType || 'password',
    status: 'connected',
    lastError: null,
    host: input.host || defaults?.imapHost,
    port: input.port || defaults?.imapPort,
    tls: input.tls ?? defaults?.tls ?? true,
    username: input.username || input.email,
    password: encryptSecret(input.password),
    smtpHost: input.smtpHost || defaults?.smtpHost,
    smtpPort: input.smtpPort || defaults?.smtpPort,
    smtpTls: input.smtpTls ?? defaults?.smtpTls ?? true,
    smtpUsername: input.smtpUsername || input.username || input.email,
    oauthProvider: null,
    oauthAccessToken: null,
    oauthRefreshToken: null,
    oauthExpiresAt: null,
    oauthScopes: null,
    oauthRedirectUri: null,
    syncEnabled: input.syncEnabled,
    idleEnabled: input.idleEnabled,
    syncSpecialFolders: true,
  }

  // Keep the owner predicate on the write too. A racing insert must never become an update.
  const account = existing
    ? await prisma.account.update({ where: { id: existing.id, ownerUserId }, data: accountData })
    : await prisma.account.create({
        data: {
          ...accountData, email: input.email, ownerUserId, adminVisible: Boolean(ownerUserId && adminVisible),
          ...(ownerUserId ? { userPermissions: { create: {
            userId: ownerUserId, canRead: true, canWrite: true, canSend: true,
          } } } : {}),
        },
      })
  return {
    ...serializeAccount(account),
    ...(ownerUserId ? { adminVisible: account.adminVisible } : {}),
    created: !existing,
  }
}

async function getUsableAccount(account: Account) {
  if (account.authType !== 'oauth') {
    return account
  }

  assertOAuthProvider(account)
  assertOAuthClientConfigured(account)

  const refreshWindowMs = 5 * 60 * 1000
  if (account.oauthAccessToken && account.oauthExpiresAt && account.oauthExpiresAt.getTime() > Date.now() + refreshWindowMs) {
    return account
  }

  if (!account.oauthRefreshToken) {
    const message = 'OAuth reconnect required: refresh token is missing'
    await recordOAuthAccountError(account.id, message)
    throw createOAuthReconnectError(message)
  }

  return await refreshOAuthAccessToken(account)
}

function assertOAuthProvider(account: Account) {
  if (account.oauthProvider !== 'gmail' && account.oauthProvider !== 'outlook') {
    throw createApiError(400, 'ACCOUNT_OAUTH_PROVIDER_UNSUPPORTED', 'OAuth 服务商不支持', {
      provider: account.oauthProvider,
    })
  }
}

function assertOAuthClientConfigured(account: Account) {
  const provider = account.oauthProvider
  const configured = provider === 'gmail'
    ? Boolean(process.env.GMAIL_CLIENT_ID?.trim() && process.env.GMAIL_CLIENT_SECRET?.trim())
    : Boolean(process.env.OUTLOOK_CLIENT_ID?.trim() && process.env.OUTLOOK_CLIENT_SECRET?.trim())

  if (!configured) {
    throw createApiError(500, 'ACCOUNT_OAUTH_CLIENT_NOT_CONFIGURED', `${provider === 'gmail' ? 'Gmail' : 'Outlook'} OAuth 客户端未配置`, {
      provider,
    })
  }
}

async function recordOAuthAccountError(accountId: string, message: string) {
  await prisma.account.update({
    where: { id: accountId },
    data: {
      status: 'error',
      lastError: message,
    },
  }).catch(() => undefined)

  await prisma.syncLog.create({
    data: {
      accountId,
      mode: 'oauth',
      status: 'error',
      message,
      startedAt: new Date(),
      endedAt: new Date(),
    },
  }).catch(() => undefined)
}

async function refreshOAuthAccessToken(account: Account) {
  const refreshToken = decryptSecret(account.oauthRefreshToken)
  if (!refreshToken || (account.oauthProvider !== 'gmail' && account.oauthProvider !== 'outlook')) {
    return account
  }

  let token: Awaited<ReturnType<typeof refreshGmailAccessToken>>
  try {
    token = account.oauthProvider === 'gmail'
      ? await refreshGmailAccessToken(refreshToken)
      : await refreshOutlookAccessToken(refreshToken, account.oauthRedirectUri || getOAuthRedirectUri('outlook'))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'OAuth token refresh failed'
    await recordOAuthAccountError(account.id, message)

    throw isOAuthReconnectMessage(message) ? createOAuthReconnectError(message) : error
  }

  return await prisma.account.update({
    where: { id: account.id },
    data: {
      oauthAccessToken: encryptSecret(token.accessToken),
      oauthExpiresAt: token.expiresAt,
      status: 'connected',
      lastError: null,
    },
  })
}

async function refreshGmailAccessToken(refreshToken: string) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID || '',
      client_secret: process.env.GMAIL_CLIENT_SECRET || '',
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  const token = await response.json()
  if (!response.ok) {
    throw new Error(formatOAuthRefreshError('Gmail', token))
  }

  return {
    accessToken: token.access_token,
    expiresAt: token.expires_in ? new Date(Date.now() + Number(token.expires_in) * 1000) : null,
  }
}

async function refreshOutlookAccessToken(refreshToken: string, redirectUri: string) {
  const response = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.OUTLOOK_CLIENT_ID || '',
      client_secret: process.env.OUTLOOK_CLIENT_SECRET || '',
      refresh_token: refreshToken,
      redirect_uri: redirectUri,
      grant_type: 'refresh_token',
    }),
  })
  const token = await response.json()
  if (!response.ok) {
    throw new Error(formatOAuthRefreshError('Outlook', token))
  }

  return {
    accessToken: token.access_token,
    expiresAt: token.expires_in ? new Date(Date.now() + Number(token.expires_in) * 1000) : null,
  }
}

function formatOAuthRefreshError(provider: string, token: { error?: string, error_description?: string }) {
  const message = token.error_description || `${provider} token refresh failed`
  if (token.error === 'invalid_grant' || /revoked|expired|invalid grant|refresh token/i.test(message)) {
    return `OAuth reconnect required: ${message}`
  }

  return message
}

async function safeCloseImapClient(client: ImapFlow | null | undefined) {
  if (!client) return
  try {
    if (client.usable) {
      await client.logout()
    }
  } catch {
    // Connection may already be closed or timed out.
  } finally {
    try {
      client.close()
    } catch {
      // Ignore socket close errors.
    }
  }
}

async function createImapClient(accountInput: Account) {
  const account = await getUsableAccount(accountInput)
  const password = decryptSecret(account.password)
  const accessToken = decryptSecret(account.oauthAccessToken)

  if (!account.host || !account.port || !account.username) {
    throw new Error('IMAP settings are incomplete')
  }

  const client = new ImapFlow({
    host: normalizeMailHost(account.host),
    port: account.port,
    secure: account.tls,
    connectionTimeout: 30_000,
    greetingTimeout: 16_000,
    socketTimeout: 300_000,
    maxIdleTime: 90_000,
    auth: accessToken
      ? {
          user: account.username,
          accessToken,
        }
      : {
          user: account.username,
          pass: password || '',
        },
    logger: false,
  })

  // Always attach a default error handler so socket idle timeouts / resets
  // never become unhandled EventEmitter errors that crash the Node process.
  client.on('error', (error) => {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[imap-client] ${account.email} error: ${message}`)
  })

  return client
}

async function createSmtpTransporter(accountInput: Account) {
  const account = await getUsableAccount(accountInput)
  const password = decryptSecret(account.password)
  const accessToken = decryptSecret(account.oauthAccessToken)

  if (!account.smtpHost || !account.smtpPort) {
    throw createApiError(400, 'ACCOUNT_SMTP_NOT_CONFIGURED', '邮箱账号 SMTP 配置不完整，无法发送邮件', {
      accountId: account.id,
      missing: [
        ...(!account.smtpHost ? ['smtpHost'] : []),
        ...(!account.smtpPort ? ['smtpPort'] : []),
      ],
    })
  }

  return {
    account,
    transporter: nodemailer.createTransport({
      host: normalizeMailHost(account.smtpHost),
      port: account.smtpPort,
      secure: account.smtpTls ?? account.smtpPort === 465,
      auth: accessToken
        ? {
            type: 'OAuth2',
            user: account.smtpUsername || account.username || account.email,
            accessToken,
          }
        : {
            user: account.smtpUsername || account.username || account.email,
            pass: password || '',
          },
    }),
  }
}

export async function testAccountConnection(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  const startedAt = new Date()
  const skipped = await skipRemoteAccountOperation(account, 'test', startedAt)
  if (skipped) {
    return skipped
  }

  let client: ImapFlow | null = null
  try {
    client = await createImapClient(account)
    await client.connect()
    await client.mailboxOpen('INBOX')
    await safeCloseImapClient(client)
    client = null

    await prisma.account.update({
      where: { id: accountId },
      data: { status: 'connected', lastError: null },
    })

    await prisma.syncLog.create({
      data: {
        accountId,
        mode: 'test',
        status: 'success',
        message: 'Connection test passed',
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: true }
  } catch (error) {
    await safeCloseImapClient(client)
    const message = error instanceof Error ? error.message : 'Connection test failed'
    await prisma.account.update({
      where: { id: accountId },
      data: { status: 'error', lastError: message },
    })
    await prisma.syncLog.create({
      data: {
        accountId,
        mode: 'test',
        status: 'error',
        message,
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: false, error: message }
  }
}

export async function testSmtpConnection(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  const startedAt = new Date()
  const skipped = await skipRemoteAccountOperation(account, 'smtp-test', startedAt)
  if (skipped) {
    return skipped
  }

  try {
    const { transporter } = await createSmtpTransporter(account)
    await transporter.verify()

    await prisma.account.update({
      where: { id: accountId },
      data: { status: 'connected', lastError: null },
    })

    await prisma.syncLog.create({
      data: {
        accountId,
        mode: 'smtp-test',
        status: 'success',
        message: 'SMTP connection test passed',
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'SMTP connection test failed'
    await prisma.account.update({
      where: { id: accountId },
      data: { status: 'error', lastError: message },
    })
    await prisma.syncLog.create({
      data: {
        accountId,
        mode: 'smtp-test',
        status: 'error',
        message,
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: false, error: message }
  }
}

async function skipRemoteAccountOperation(account: Account, mode: string, startedAt: Date) {
  const reason = account.status === 'disabled'
    ? 'disabled-account'
    : isDemoAccount(account)
      ? 'demo-account'
      : null

  if (!reason) {
    return null
  }

  const message = reason === 'disabled-account'
    ? 'Skipped: account is disabled'
    : 'Skipped: demo account does not connect to remote mail servers'
  await prisma.syncLog.create({
    data: {
      accountId: account.id,
      mode,
      status: 'skipped',
      message,
      startedAt,
      endedAt: new Date(),
    },
  })

  return { ok: true, skipped: true, reason, message, folder: 'INBOX', newCount: 0 }
}

export async function syncAccount(accountId: string, mode = 'manual', options: { folder?: string, enqueueOnFailure?: boolean } = {}) {
  const folderPath = normalizeSyncFolderPath(options.folder)
  const syncRun = await tryStartSyncRun(accountId, folderPath, mode)

  if (!syncRun.started) {
    await prisma.syncLog.create({
      data: {
        accountId,
        mode,
        status: 'skipped',
        message: `Skipped ${folderPath}: sync already running (${syncRun.existing.mode} since ${syncRun.existing.startedAt.toISOString()})`,
        newCount: 0,
        startedAt: new Date(),
        endedAt: new Date(),
      },
    }).catch(() => undefined)

    return {
      ok: true,
      skipped: true,
      reason: 'sync-already-running',
      folder: folderPath,
      running: syncRun.existing,
      newCount: 0,
    }
  }

  try {
    return await syncAccountUnlocked(accountId, mode, { folder: folderPath, enqueueOnFailure: options.enqueueOnFailure })
  } finally {
    await finishSyncRun(syncRun.key)
  }
}

export async function syncConfiguredAccount(accountId: string, mode = 'manual') {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  const folders = await resolveConfiguredSyncFolders(account)
  const results = []

  for (const folder of folders) {
    results.push(await syncAccount(accountId, mode, { folder }))
  }

  return {
    ok: results.every((result) => result.ok),
    accountId,
    folders,
    newCount: results.reduce((total, result) => total + (result.newCount || 0), 0),
    results,
  }
}

async function syncAccountUnlocked(accountId: string, mode = 'manual', options: { folder?: string, enqueueOnFailure?: boolean } = {}) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  const startedAt = new Date()
  let newCount = 0
  const folderPath = options.folder || 'INBOX'
  let highestSeenUid = 0
  let uidValidity: string | null = null
  let cursorLastUid = 0

  if (account.status === 'disabled') {
    await prisma.syncLog.create({
      data: {
        accountId,
        mode,
        status: 'skipped',
        message: `Skipped ${folderPath}: account is disabled`,
        newCount,
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: true, skipped: true, reason: 'disabled-account', folder: folderPath, newCount }
  }

  if (!account.syncEnabled) {
    await prisma.syncLog.create({
      data: {
        accountId,
        mode,
        status: 'skipped',
        message: `Skipped ${folderPath}: sync is disabled for this account`,
        newCount,
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: true, skipped: true, reason: 'sync-disabled', folder: folderPath, newCount }
  }

  if (isDemoAccount(account)) {
    await prisma.syncLog.create({
      data: {
        accountId,
        mode,
        status: 'skipped',
        message: `Skipped ${folderPath}: demo account does not connect to remote mail servers`,
        newCount,
        startedAt,
        endedAt: new Date(),
      },
    })

    return { ok: true, skipped: true, reason: 'demo-account', folder: folderPath, newCount }
  }

  let client: ImapFlow | null = null
  try {
    client = await createImapClient(account)
    await client.connect()
    const lock = await client.getMailboxLock(folderPath)

    try {
      const mailbox = await client.mailboxOpen(folderPath) as {
        uidValidity?: string | number | bigint
        uidNext?: number
      }
      uidValidity = typeof mailbox.uidValidity === 'undefined' ? null : String(mailbox.uidValidity)
      const cursor = await prisma.syncCursor.findUnique({
        where: {
          accountId_folder: {
            accountId,
            folder: folderPath,
          },
        },
      })
      cursorLastUid = cursor && cursor.uidValidity === uidValidity ? cursor.lastUid : 0
      highestSeenUid = cursorLastUid
      const fallbackSince = new Date(Date.now() - account.syncInitialDays * 24 * 60 * 60 * 1000)
      const since = cursorLastUid ? null : fallbackSince
      // 第一阶段只取信封与大小，不取 source：否则 ImapFlow 会先把整封超大邮件
      // 下进内存，循环里的 size 判断根本来不及拦截。
      const fetchSource = cursorLastUid
        ? client.fetch(`${cursorLastUid + 1}:*`, { uid: true, envelope: true, flags: true, size: true }, { uid: true })
        : client.fetch({ since: since ?? fallbackSince }, { uid: true, envelope: true, flags: true, size: true })

      // 必须先把元数据流消费完再逐封取正文：在 FETCH 流进行中插入 fetchOne
      // 会与外层命令的未标记响应交错。
      const pendingMessages = []
      for await (const message of fetchSource) {
        if (!message.uid || message.uid <= cursorLastUid) continue
        if (pendingMessages.length >= account.syncMaxMessages) break
        pendingMessages.push(message)
      }

      pendingMessages.sort((a, b) => a.uid - b.uid)
      for (const message of pendingMessages) {
        const identity = { accountId, remoteFolder: folderPath, uidValidity: uidValidity ?? '', uid: message.uid }
        highestSeenUid = Math.max(highestSeenUid, message.uid)

        // 超大邮件只登记信封，不做 simpleParser，避免整封原始邮件与附件把内存和数据库打爆。
        if (typeof message.size === 'number' && message.size > MAX_INCOMING_MESSAGE_BYTES) {
          const envelope = message.envelope
          const oversizedMessageId = envelope?.messageId || `${account.id}:${message.uid}`
          const alreadyStored = await prisma.email.findFirst({
            where: identity,
            select: { id: true },
          })
          if (!alreadyStored) {
            const note = `邮件原始大小 ${Math.round(message.size / 1024 / 1024)} MB，超过同步上限 ${Math.round(MAX_INCOMING_MESSAGE_BYTES / 1024 / 1024)} MB，正文与附件未同步，请到原邮箱查看。`
            await prisma.email.create({
              data: {
                ...identity,
                messageId: oversizedMessageId,
                folder: folderPath,
                subject: envelope?.subject || '(No subject)',
                fromName: envelope?.from?.[0]?.name || null,
                fromAddress: envelope?.from?.[0]?.address || '',
                to: envelope?.to?.map((item) => item.address).filter(Boolean).join(', ') || account.email,
                cc: envelope?.cc?.map((item) => item.address).filter(Boolean).join(', ') || null,
                date: envelope?.date || new Date(),
                isRead: hasImapFlag(message.flags, '\\Seen'),
                isFlagged: hasImapFlag(message.flags, '\\Flagged'),
                isDeleted: hasImapFlag(message.flags, '\\Deleted'),
                labelsJson: JSON.stringify([folderPath]),
                snippet: note,
                bodyText: note,
              },
            })
            newCount += 1
          }
          continue
        }

        // 第二阶段：只对通过大小预检的邮件单独取正文。
        const bodyMessage = await client.fetchOne(String(message.uid), { source: true }, { uid: true })
        if (!bodyMessage || !bodyMessage.source) {
          // A vanished message can be skipped only when a second lookup confirms expunge.
          const remaining = await client.search({ uid: String(message.uid) }, { uid: true })
          if (Array.isArray(remaining) && remaining.length === 0) continue
          throw new Error('IMAP 未返回邮件正文，保留游标等待重试：' + message.uid)
        }
        const parsed = await simpleParser(bodyMessage.source)
        const messageId = parsed.messageId || `${account.id}:${message.uid}`
        let existing = await prisma.email.findFirst({ where: identity })
        if (!existing && parsed.messageId) {
          const pending = await prisma.email.findMany({
            where: { accountId, folder: folderPath, messageId, uidValidity: { startsWith: 'pending:' } },
            take: 2,
          })
          if (pending.length === 1) existing = pending[0]
        }

        const labels = [folderPath]
        const isRead = hasImapFlag(message.flags, '\\Seen')
        const isFlagged = hasImapFlag(message.flags, '\\Flagged')
        const isDeleted = hasImapFlag(message.flags, '\\Deleted')
        const textBody = parsed.text || ''
        const htmlBody = typeof parsed.html === 'string' ? parsed.html : ''
        const remoteImages = extractRemoteImages(htmlBody)
        const cidImages = extractCidImages(parsed.attachments)
        const attachments = prepareIncomingAttachments(parsed.attachments)
        const systemSettings = getCachedSystemSettings()
        const data: Prisma.EmailUncheckedCreateInput = {
          ...identity,
          messageId,
          inReplyTo: parsed.inReplyTo || null,
          referencesJson: JSON.stringify(normalizeMessageReferences(parsed.references)),
          folder: folderPath,
          subject: parsed.subject || '(No subject)',
          fromName: parsed.from?.value?.[0]?.name || null,
          fromAddress: parsed.from?.value?.[0]?.address || '',
          to: formatParsedAddresses(parsed.to) || account.email,
          cc: formatParsedAddresses(parsed.cc),
          date: parsed.date || new Date(),
          isRead,
          isNew: !isRead && !isDeleted && !existing,
          isFlagged,
          isDeleted,
          labelsJson: JSON.stringify(labels),
          hasAttachment: Boolean(attachments.length),
          attachmentsJson: JSON.stringify(attachments.map(({ content: _content, ...attachment }) => ({
            ...attachment,
            size: Number.isFinite(attachment.size) ? attachment.size : null,
            downloadable: Boolean(_content),
          }))),
          remoteImagesJson: JSON.stringify(remoteImages),
          cidImagesJson: JSON.stringify(cidImages),
          snippet: buildSnippet(textBody, htmlBody),
          bodyText: truncateValue(textBody, resolveBodyLimit(systemSettings.maxBodyTextChars, account.syncMaxBodyChars)),
          bodyHtml: truncateValue(htmlBody, resolveBodyLimit(systemSettings.maxBodyHtmlChars, account.syncMaxBodyChars)),
        }

        if (existing) {
          const updatedEmail = await prisma.email.update({
            where: { id: existing.id },
            data: {
              ...identity,
              isRead: data.isRead,
              isFlagged: data.isFlagged,
              isDeleted: data.isDeleted,
              inReplyTo: data.inReplyTo,
              referencesJson: data.referencesJson,
              hasAttachment: data.hasAttachment,
              remoteImagesJson: data.remoteImagesJson,
              cidImagesJson: data.cidImagesJson,
              snippet: data.snippet,
              bodyText: data.bodyText,
              bodyHtml: data.bodyHtml,
              updatedAt: new Date(),
            },
          })
          await replaceEmailAttachments(updatedEmail.id, account.id, attachments)
        } else {
          // 先建空附件清单，附件行与 attachmentsJson 由 replaceEmailAttachments 同事务写入。
          const createdEmail = await prisma.email.create({ data: { ...data, attachmentsJson: '[]' } })
          await replaceEmailAttachments(createdEmail.id, account.id, attachments)
          await applyRulesForEmail(createdEmail.id)
          // 通知里含最长 8 秒的 webhook 请求，不能串在同步主循环里拖慢整账户入库。
          void triggerNotificationsForEmail(createdEmail.id).catch((error) => {
            console.error('[mail-sync] notification dispatch failed', error)
          })
          newCount += 1
        }
        const thread = [...new Set([parsed.inReplyTo, ...normalizeMessageReferences(parsed.references)].filter((id): id is string => Boolean(id)))]
        if (thread.length && folderPath.toUpperCase() === 'INBOX') {
          await prisma.sentMessage.updateMany({
            where: { accountId, followUpStatus: 'pending', status: { in: ['sent', 'sent-local', 'appending'] }, messageId: { in: thread } },
            data: { followUpStatus: 'replied' },
          })
        }
      }

      if (!highestSeenUid && mailbox.uidNext && mailbox.uidNext > 1) {
        highestSeenUid = mailbox.uidNext - 1
      }
    } finally {
      lock.release()
      await safeCloseImapClient(client)
      client = null
    }

    const finalLastUid = Math.max(highestSeenUid, cursorLastUid)

    await prisma.syncCursor.upsert({
      where: {
        accountId_folder: {
          accountId,
          folder: folderPath,
        },
      },
      create: {
        accountId,
        folder: folderPath,
        uidValidity,
        lastUid: finalLastUid,
        lastSyncedAt: new Date(),
      },
      update: {
        uidValidity,
        lastUid: finalLastUid,
        lastSyncedAt: new Date(),
      },
    })

    await prisma.account.update({
      where: { id: accountId },
      data: { status: 'connected', lastError: null, lastSyncAt: new Date() },
    })
    await prisma.syncLog.create({
      data: {
        accountId,
        mode,
        status: 'success',
        message: `Synced ${folderPath}${cursorLastUid ? ` from UID ${cursorLastUid + 1}` : ' with date backfill'}`,
        newCount,
        startedAt,
        endedAt: new Date(),
      },
    })

    return {
      ok: true,
      folder: folderPath,
      newCount,
      uidValidity,
      previousLastUid: cursorLastUid,
      lastUid: finalLastUid,
    }
  } catch (error) {
    await safeCloseImapClient(client)
    client = null
    const message = error instanceof Error ? error.message : 'Sync failed'
    await prisma.account.update({
      where: { id: accountId },
      data: { status: 'error', lastError: message },
    })
    await prisma.syncLog.create({
      data: {
        accountId,
        mode,
        status: 'error',
        message: options.folder ? `${folderPath}: ${message}` : message,
        newCount,
        startedAt,
        endedAt: new Date(),
      },
    })

    if (options.enqueueOnFailure !== false) {
      await enqueueRetryJob({
        type: 'mail.sync',
        dedupeKey: `mail.sync:${accountId}:${folderPath}`,
        accountId,
        targetType: 'account',
        targetId: accountId,
        payload: { folder: folderPath },
        summary: { folder: folderPath, mode },
        lastError: message,
      }).catch(() => undefined)
    }

    return { ok: false, error: message, folder: folderPath, newCount }
  }
}

// Nullable passwords are normal for OAuth. SQL NOT equality alone also drops NULL.
export const syncableAccounts = {
  syncEnabled: true,
  status: { notIn: ['disabled', 'demo'] },
  OR: [{ password: null }, { password: { not: 'encrypted-demo-token' } }],
} satisfies Prisma.AccountWhereInput

export async function syncAllAccounts(mode = 'manual', allowedIds?: string[]) {
  const accounts = await prisma.account.findMany({
    where: { ...syncableAccounts, ...(allowedIds ? { id: { in: allowedIds } } : {}) },
  })

  const results = []
  for (const account of accounts) {
    const effectiveIntervalMs = account.syncIntervalMs ?? getCachedSystemSettings().syncIntervalMs
    if (mode === 'scheduled' && account.lastSyncAt && Date.now() - account.lastSyncAt.getTime() < effectiveIntervalMs) {
      results.push({
        ok: true,
        skipped: true,
        reason: 'account-interval-not-due',
        accountId: account.id,
        nextSyncAt: new Date(account.lastSyncAt.getTime() + effectiveIntervalMs),
      })
      continue
    }
    results.push(await syncConfiguredAccount(account.id, mode))
  }

  return results
}

async function resolveConfiguredSyncFolders(account: Account) {
  const configured = parseSyncFolders(account.syncFoldersJson)
  if (!account.syncSpecialFolders || isDemoAccount(account) || account.status === 'disabled') {
    return configured
  }

  try {
    const folders = await listFolders(account.id)
    const special = folders
      .filter((folder) => ['sent', 'archive', 'trash', 'junk'].includes(folder.role))
      .map((folder) => folder.path)
    return [...new Set([...configured, ...special])]
  } catch {
    return configured
  }
}

function resolveBodyLimit(globalLimit: number, accountLimit: number | null) {
  return accountLimit ? Math.min(globalLimit, accountLimit) : globalLimit
}

export async function sendMail(input: {
  accountId: string
  to: string
  cc?: string
  bcc?: string
  subject: string
  bodyText?: string
  bodyHtml?: string
  fromName?: string
  attachments?: OutgoingAttachment[]
  inReplyTo?: string
  references?: string[]
  senderUserId?: string
  senderAgentAppId?: string
  followUpDelayMs?: number
}, options: { sentMessageId?: string, queueManaged?: boolean, pendingRecipients?: string[] } = {}) {
  const accountRecord = await prisma.account.findUniqueOrThrow({ where: { id: input.accountId } })
  assertCanSendMail(accountRecord)
  const startedAt = new Date()
  let account = accountRecord
  const deliveryInput = withBodyFallback(input)
  let sentMessageId = options.sentMessageId
  if (!sentMessageId) {
    const attachments = await prepareSentAttachmentRecords(account.id, input.attachments ?? [])
    const created = await prisma.sentMessage.create({
      data: {
        accountId: account.id, to: input.to, cc: input.cc, bcc: input.bcc,
        subject: input.subject, bodyText: deliveryInput.bodyText, bodyHtml: deliveryInput.bodyHtml,
        inReplyTo: input.inReplyTo, referencesJson: JSON.stringify(input.references ?? []),
        senderUserId: input.senderUserId, followUpDelayMs: input.followUpDelayMs,
        senderAgentAppId: input.senderAgentAppId, deliveryStartedAt: startedAt,
        status: 'sending', attachments: { create: attachments },
      },
      select: { id: true },
    })
    sentMessageId = created.id
  }
  let smtpStarted = false
  const attempt = {
    id: randomUUID(), accountId: account.id, startedAt,
    mode: options.sentMessageId ? 'retry-send' : 'initial-send',
  }
  const submitted = options.pendingRecipients ?? [input.to, input.cc, input.bcc].join(',').split(/[,;]/)
  let accepted: { info: SentMessageInfo, recipients: ReturnType<typeof smtpRecipients>, warning: string | null } | undefined
  try {
    const smtp = await createSmtpTransporter(accountRecord)
    account = smtp.account
    const fromName = input.fromName ?? account.displayName

    const message = {
      from: fromName ? { name: fromName, address: account.email } : account.email,
      // Keep the visible To/Cc headers and Bcc privacy. Only RCPT TO changes on retry.
      ...(options.pendingRecipients ? { envelope: { from: account.email, to: options.pendingRecipients } } : {}),
      to: deliveryInput.to,
      cc: deliveryInput.cc,
      bcc: deliveryInput.bcc,
      subject: deliveryInput.subject,
      text: deliveryInput.bodyText,
      html: deliveryInput.bodyHtml,
      inReplyTo: deliveryInput.inReplyTo,
      references: deliveryInput.references,
      attachments: deliveryInput.attachments?.map((attachment) => ({
        filename: attachment.filename,
        contentType: attachment.contentType,
        content: attachment.content,
      })),
    }
    smtpStarted = true
    const info = await smtp.transporter.sendMail(message)
    const recipients = smtpRecipients(info, submitted)
    if (!recipients.accepted.length && recipients.rejected.length) {
      throw Object.assign(new Error('SMTP 拒绝了全部收件人'), recipients)
    }
    const warning = recipients.rejected.length ? partialDeliveryWarning(recipients.rejected) : null
    accepted = { info, recipients, warning }
    const sentAt = new Date()
    // Commit the SMTP result and the next envelope together, before any IMAP work.
    await prisma.sentMessage.update({
      where: { id: sentMessageId },
      data: {
        messageId: info.messageId, status: 'appending', deliveryStartedAt: sentAt, sentAt, error: warning,
        pendingRecipientsJson: warning ? JSON.stringify(recipients.rejected) : null,
        attempts: { create: {
          ...attempt, status: warning ? 'partial' : 'success', error: warning, finishedAt: sentAt,
          smtpResponse: getSmtpResponse(info), recipientResultJson: JSON.stringify(recipients),
        } },
        ...(input.followUpDelayMs != null ? {
          followUpAt: new Date(sentAt.getTime() + input.followUpDelayMs), followUpStatus: 'pending',
        } : {}),
      },
    })
    const appendResult = await appendSentMessage(account, deliveryInput, info).catch((error) => ({
      ok: false,
      folder: undefined,
      error: error instanceof Error ? error.message : 'Failed to append sent message',
    }))

    const deliveryError = [warning, appendResult.error].filter(Boolean).join(' ') || null
    await prisma.sentMessage.update({
      where: { id: sentMessageId },
      data: {
        status: warning ? 'partial' : appendResult.ok ? 'sent' : 'sent-local',
        error: deliveryError,
        attempts: appendResult.ok ? undefined : { update: {
          where: { id: attempt.id },
          data: { status: warning ? 'partial' : 'sent-local', error: deliveryError },
        } },
      },
    })
    if (!warning && options.sentMessageId && !options.queueManaged) {
      await markSentRetryJobSuccess(sentMessageId, 'mail.send').catch(() => undefined)
    }
    if (!appendResult.ok && sentMessageId) {
      const retryJob = await enqueueRetryJob({
        type: 'mail.appendSent',
        dedupeKey: `mail.appendSent:${sentMessageId}`,
        accountId: account.id,
        targetType: 'sentMessage',
        targetId: sentMessageId,
        payload: { sentMessageId },
        summary: {
          to: deliveryInput.to,
          subject: deliveryInput.subject,
          messageId: info.messageId,
        },
        lastError: appendResult.error,
      }).catch(() => undefined)
      if (retryJob) await prisma.sentMessageAttempt.update({
        where: { id: attempt.id },
        data: { retryJobId: retryJob.id },
      }).catch(() => undefined)
    }

    await prisma.account.update({
      where: { id: account.id },
      data: { status: 'connected', lastError: null },
    })
    await prisma.syncLog.create({
      data: {
        accountId: account.id,
        mode: 'send',
        status: warning ? 'partial' : 'success',
        message: warning ?? (appendResult.ok
          ? `Message sent and appended to ${appendResult.folder ?? 'Sent'}`
          : `Message sent; sent copy is local only${appendResult.error ? `: ${appendResult.error}` : ''}`),
        startedAt,
        endedAt: new Date(),
      },
    }).catch(() => undefined)

    return { ok: !warning, partial: Boolean(warning), warning, recipients, messageId: info.messageId, sentMessageId, remoteAppend: appendResult }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Send failed'
    if (accepted) {
      const { info, recipients, warning } = accepted
      console.error('[mail-send] post-delivery persistence failed', sentMessageId, reason)
      await prisma.sentMessage.update({
        where: { id: sentMessageId, status: { in: ['sending', 'appending'] } },
        data: {
          status: warning ? 'partial' : 'sent-local', messageId: info.messageId, sentAt: new Date(),
          error: [warning, reason].filter(Boolean).join(' '),
          pendingRecipientsJson: warning ? JSON.stringify(recipients.rejected) : null,
          attempts: { upsert: {
            where: { id: attempt.id },
            create: { ...attempt, status: warning ? 'partial' : 'sent-local', error: warning ?? reason,
              recipientResultJson: JSON.stringify(recipients), smtpResponse: getSmtpResponse(info), finishedAt: new Date() },
            update: { status: warning ? 'partial' : 'sent-local' },
          } },
        },
      }).catch(() => undefined)
      const saved = await prisma.sentMessage.findUnique({ where: { id: sentMessageId } }).catch(() => null)
      if (saved?.status === 'sent-local') {
        await enqueueRetryJob({ type: 'mail.appendSent', dedupeKey: 'mail.appendSent:' + sentMessageId,
          accountId: account.id, targetId: sentMessageId, targetType: 'sentMessage', lastError: reason }).catch(() => undefined)
      }
      return { ok: !warning, partial: Boolean(warning), warning, recipients, messageId: info.messageId, sentMessageId,
        remoteAppend: { ok: saved?.status === 'sent', error: 'SMTP 已接收，本地记录需要核对' } }
    }
    const recipients = smtpRecipients(error)
    const refused = new Set(recipients.rejected.map(address => address.toLowerCase()))
    const envelope = smtpRecipients({}, submitted).accepted
    const rejected = envelope.length > 0 && envelope.every(address => refused.has(address.toLowerCase()))
    const detail = error as { command?: string, responseCode?: number }
    const command = typeof detail?.command === 'string' ? detail.command.toUpperCase() : undefined
    const response = detail?.responseCode
    // A dropped connection or an unclassified exception can follow delivery. Only
    // replay a known pre-DATA failure or a negative response to this delivery.
    const beforeData = ['CONN', 'EHLO', 'HELO', 'STARTTLS', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(command ?? '')
    const negative = (!command || command === 'DATA') && typeof response === 'number' && response >= 400 && response < 600
    const uncertain = smtpStarted && !beforeData && !negative && !rejected
    const message = rejected ? `SMTP 拒绝了本次全部收件人：${recipients.rejected.join('、')}` : reason
    const failedSentMessageId = sentMessageId
    await prisma.sentMessage.update({
      where: { id: sentMessageId },
      data: {
        status: uncertain ? 'unknown' : options.pendingRecipients ? 'partial' : 'error',
        error: options.pendingRecipients && !uncertain ? partialDeliveryWarning(options.pendingRecipients) + message : message,
        attempts: { create: {
          ...attempt, status: 'error', error: message, finishedAt: new Date(),
          recipientResultJson: JSON.stringify(recipients),
        } },
      },
    })
    const retryJob = !uncertain && !options.queueManaged
      ? await enqueueRetryJob({
        type: 'mail.send',
        dedupeKey: `mail.send:${failedSentMessageId}`,
        accountId: account.id,
        targetType: 'sentMessage',
        targetId: failedSentMessageId,
        payload: { sentMessageId: failedSentMessageId },
        summary: {
          to: input.to,
          subject: input.subject,
          attachmentCount: input.attachments?.length ?? 0,
        },
        lastError: message,
      }).catch(() => undefined)
      : null
    if (retryJob) await prisma.sentMessageAttempt.update({
      where: { id: attempt.id }, data: { retryJobId: retryJob.id },
    }).catch(() => undefined)
    if (!rejected) await prisma.account.update({
      where: { id: account.id },
      data: { status: 'error', lastError: message },
    }).catch(() => undefined)
    await prisma.syncLog.create({
      data: {
        accountId: account.id,
        mode: 'send',
        status: 'error',
        message,
        startedAt,
        endedAt: new Date(),
      },
    }).catch(() => undefined)
    if (rejected) throw createApiError(422, 'SMTP_RECIPIENTS_REJECTED', message, { sentMessageId, recipients })
    throw error
  }
}

// A dead worker may already have submitted DATA. Never auto-resend an abandoned claim.
export async function recoverInterruptedDeliveries(now = new Date()) {
  const stale = { lt: new Date(now.getTime() - 30 * 60_000) }
  await prisma.$transaction([
    prisma.sentMessage.updateMany({
      where: { status: 'sending', deliveryStartedAt: stale },
      data: { status: 'unknown', error: '投递中断，请先到原邮箱核对是否已发出' },
    }),
    prisma.sentMessage.updateMany({
      where: { status: 'appending', deliveryStartedAt: stale, pendingRecipientsJson: null },
      data: { status: 'sent-local', error: '邮件已发出，请核对远端副本后再补存' },
    }),
    prisma.sentMessage.updateMany({
      where: { status: 'appending', deliveryStartedAt: stale, pendingRecipientsJson: { not: null } },
      data: { status: 'partial', error: '部分发送失败，保存副本中断，请核对远端副本' },
    }),
  ])
}

export async function retrySentMessage(sentMessageId: string, options: {
  jobType?: 'mail.send' | 'mail.appendSent'
  scheduled?: boolean
} = {}) {
  const message = await prisma.sentMessage.findUniqueOrThrow({
    where: { id: sentMessageId },
    include: { attachments: true },
  })

  if (message.status === 'sent') {
    throw createApiError(400, 'SENT_MESSAGE_ALREADY_SENT', '该邮件已经发送成功')
  }

  const partial = message.status === 'partial'
  const pending: unknown = message.pendingRecipientsJson ? JSON.parse(message.pendingRecipientsJson) : null
  if ((partial || message.pendingRecipientsJson != null) && (!Array.isArray(pending) || !pending.length
    || pending.some(value => typeof value !== 'string' || !value.trim()))) {
    throw createApiError(409, 'SENT_RECIPIENTS_UNKNOWN', '无法确认被拒绝的收件人，请核对发送记录')
  }
  const pendingRecipients = Array.isArray(pending) ? pending as string[] : undefined
  const appendOnly = (message.status === 'sent-local' || (partial && options.jobType === 'mail.appendSent')) && Boolean(message.messageId)
  const due = message.status === 'scheduled' && message.scheduledAt && message.scheduledAt <= new Date()
  if ((options.scheduled ? !due : !appendOnly && !partial && message.status !== 'error')
    || (options.jobType === 'mail.appendSent' && !appendOnly)) {
    throw createApiError(409, 'SENT_MESSAGE_NOT_RETRYABLE', '当前状态不可重试，请刷新发送记录')
  }
  const account = await prisma.account.findUniqueOrThrow({ where: { id: message.accountId } })
  const actorId = message.senderUserId ?? message.scheduledByUserId
  if (!appendOnly) {
    assertCanSendMail(account)
    if (!actorId && (message.scheduledAt || (options.jobType && !message.senderAgentAppId))) throw createApiError(403, 'ACTOR_REQUIRED', '原发件人已不存在')
    if (message.senderAgentAppId) {
      const grant = await prisma.agentMailboxPermission.findFirst({
        where: {
          agentAppId: message.senderAgentAppId, accountId: account.id, canSend: true,
          agentApp: { status: 'active', createdByUserId: actorId },
        },
      })
      if (!grant || (account.ownerUserId && account.ownerUserId !== actorId)) {
        throw createApiError(403, 'AGENT_PERMISSION_REVOKED', 'Agent 发信权限已撤销')
      }
    }
    if (actorId) {
      const actor = await prisma.user.findUnique({ where: { id: actorId } })
      if (!actor) throw createApiError(403, 'ACTOR_REQUIRED', '原发件人已不存在')
      await assertMailboxAccess(actor, message.accountId, 'canSend')
    }
  }
  const attachments = attachmentRecordsToOutgoing(message.attachments)
  if (attachments.length !== message.attachments.length) throw new Error('部分附件内容不可用')
  const headers = {
    inReplyTo: message.inReplyTo ?? undefined,
    references: normalizeMessageReferences(JSON.parse(message.referencesJson)),
  }
  const claim = await prisma.sentMessage.updateMany({
    where: { id: message.id, status: message.status, pendingRecipientsJson: message.pendingRecipientsJson,
      ...(options.scheduled ? { scheduledAt: { lte: new Date() } } : {}) },
    data: { status: appendOnly ? 'appending' : 'sending', deliveryStartedAt: new Date() },
  })
  if (claim.count !== 1) throw createApiError(409, 'SENT_MESSAGE_BUSY', '邮件已由其他任务处理')
  if (appendOnly) {
    const startedAt = new Date()
    const input = {
      to: message.to,
      cc: message.cc ?? undefined,
      bcc: message.bcc ?? undefined,
      subject: message.subject,
      bodyText: message.bodyText ?? undefined,
      bodyHtml: message.bodyHtml ?? undefined,
      attachments,
      ...headers,
    }
    const appendResult = await appendSentMessage(account, input, { messageId: message.messageId } as SentMessageInfo).catch((error) => ({
      ok: false,
      folder: undefined,
      error: error instanceof Error ? error.message : 'Failed to append sent message',
    }))

    await prisma.sentMessage.update({
      where: { id: sentMessageId },
      data: {
        status: pendingRecipients ? 'partial' : appendResult.ok ? 'sent' : 'sent-local',
        error: [pendingRecipients && partialDeliveryWarning(pendingRecipients), appendResult.error].filter(Boolean).join(' ') || null,
      },
    })
    const retryJob = options.jobType ? null : appendResult.ok
      ? await markSentRetryJobSuccess(sentMessageId, 'mail.appendSent').catch(() => undefined)
      : await enqueueRetryJob({
          type: 'mail.appendSent',
          dedupeKey: `mail.appendSent:${sentMessageId}`,
          accountId: account.id,
          targetType: 'sentMessage',
          targetId: sentMessageId,
          payload: { sentMessageId },
          summary: {
            to: input.to,
            subject: input.subject,
            messageId: message.messageId,
          },
          lastError: appendResult.error,
        }).catch(() => undefined)
    await createSentMessageAttempt({
      sentMessageId,
      accountId: account.id,
      mode: 'retry-append',
      status: appendResult.ok ? 'success' : 'error',
      error: appendResult.ok ? null : appendResult.error,
      smtpResponse: appendResult.ok ? `Appended to ${appendResult.folder ?? 'Sent'}` : null,
      startedAt,
      finishedAt: new Date(),
      retryJobId: retryJob?.id ?? null,
    }).catch(() => undefined)

    return {
      ok: appendResult.ok,
      messageId: message.messageId,
      appendOnly: true,
      remoteAppend: appendResult,
    }
  }

  return await sendMail({
    accountId: message.accountId,
    to: message.to,
    cc: message.cc ?? undefined,
    bcc: message.bcc ?? undefined,
    subject: message.subject,
    bodyText: message.bodyText ?? undefined,
    bodyHtml: message.bodyHtml ?? undefined,
    attachments,
    ...headers,
    senderUserId: actorId ?? undefined,
    followUpDelayMs: message.followUpDelayMs ?? undefined,
  }, { sentMessageId, queueManaged: Boolean(options.jobType), pendingRecipients })
}

function assertCanSendMail(account: Account) {
  if (account.status === 'disabled') {
    throw createApiError(400, 'ACCOUNT_DISABLED', '邮箱账号已停用')
  }
  if (isDemoAccount(account)) {
    throw createApiError(400, 'DEMO_ACCOUNT_SEND_FORBIDDEN', '演示邮箱不能发送真实邮件')
  }
}

function getSmtpResponse(info: SentMessageInfo) {
  const response = (info as { response?: unknown }).response
  return typeof response === 'string' ? response : null
}

async function markSentRetryJobSuccess(sentMessageId: string, type: 'mail.send' | 'mail.appendSent') {
  return await prisma.retryJob.update({
    where: { dedupeKey: `${type}:${sentMessageId}` },
    data: {
      status: 'success',
      lockedAt: null,
      finishedAt: new Date(),
      lastError: null,
    },
  })
}

function createOAuthReconnectError(message: string) {
  return createApiError(401, 'ACCOUNT_OAUTH_RECONNECT_REQUIRED', '邮箱 OAuth 授权不可用，需要重新连接邮箱账号', {
    reason: message,
  })
}

function isOAuthReconnectMessage(message: string) {
  return /OAuth reconnect required|revoked|expired|invalid grant|refresh token/i.test(message)
}

export async function syncRemoteEmailState(emailId: string, updates: {
  isRead?: boolean
  isFlagged?: boolean
  isDeleted?: boolean
  folder?: string
  sourceFolder?: string
}, options: { enqueueOnFailure?: boolean } = {}) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    include: { account: true },
  })

  if (!email) {
    throw new Error('Email not found')
  }

  // Local messages have no positive IMAP UID. A pending MOVE still has a
  // source UID and must go through the identity checks and retry path below.
  if (!email.uid || email.uid <= 0) {
    return { ok: true, skipped: true, reason: 'no-remote-uid' }
  }

  if (isDemoAccount(email.account)) {
    return { ok: true, skipped: true, reason: 'demo-account' }
  }
  if (email.account.status === 'disabled') {
    return { ok: true, skipped: true, reason: 'disabled-account' }
  }
  if (!email.account.syncEnabled) {
    return { ok: true, skipped: true, reason: 'sync-disabled' }
  }

  let client: ImapFlow | null = null
  try {
    client = await createImapClient(email.account)
    await client.connect()
    const mailboxPath = normalizeMailboxPath(email.remoteFolder || updates.sourceFolder || email.folder)
    const opened = await client.mailboxOpen(mailboxPath)
    if (!email.remoteFolder || String(opened.uidValidity ?? '') !== email.uidValidity) {
      throw new Error('远端邮件标识待重新同步，已暂停操作')
    }
    if (updates.sourceFolder && normalizeMailboxPath(updates.sourceFolder) !== mailboxPath && updates.folder) {
      throw new Error('邮件来源文件夹已变更，请刷新邮件')
    }

    const uidRange = `${email.uid}`
    const imapClient = client as unknown as {
      messageFlagsAdd: (range: string, flags: string[], options: { uid: boolean }) => Promise<unknown>
      messageFlagsRemove: (range: string, flags: string[], options: { uid: boolean }) => Promise<unknown>
    }

    const flags = [
      ['\\Seen', updates.isRead],
      ['\\Flagged', updates.isFlagged],
      ['\\Deleted', updates.isDeleted],
    ] as const
    for (const [flag, enabled] of flags) {
      if (typeof enabled !== 'boolean') continue
      const applied = enabled
        ? await imapClient.messageFlagsAdd(uidRange, [flag], { uid: true })
        : await imapClient.messageFlagsRemove(uidRange, [flag], { uid: true })
      if (applied === false) throw new Error('IMAP 标记更新未完成：' + flag)
    }

    let movedTo: string | undefined
    if (updates.folder && normalizeMailboxPath(updates.folder) !== mailboxPath) {
      movedTo = await resolveMoveTarget(client, updates.folder)
      const moved = await client.messageMove(uidRange, movedTo, { uid: true })
      if (!moved) throw new Error('IMAP 移动未完成')
      const newUid = moved.uidMap?.get(email.uid)
      const validity = moved.uidValidity == null ? null : String(moved.uidValidity)
      const pending = { remoteFolder: null, uidValidity: 'pending:' + email.id }
      const target = { folder: movedTo, labelsJson: JSON.stringify([movedTo]) }
      // Never reuse a source UID for an unconfirmed destination.
      await prisma.email.update({
        where: { id: email.id },
        data: { ...target, ...pending },
      })
      if (newUid && validity) {
        await prisma.email.update({
          where: { id: email.id },
          data: { remoteFolder: movedTo, uid: newUid, uidValidity: validity },
        }).catch(async error => {
          if (error?.code !== 'P2002') throw error
          // Destination sync raced MOVE. Keep the local references but retire the duplicate.
          await prisma.email.update({ where: { id: email.id }, data: { isDeleted: true } })
        })
      }
    }

    await safeCloseImapClient(client)
    client = null
    return { ok: true, ...(movedTo ? { folder: movedTo } : {}) }
  } catch (error) {
    await safeCloseImapClient(client)
    client = null

    if (updates.folder && email.remoteFolder && updates.folder !== email.remoteFolder) {
      // Only revert this optimistic change if a later move has not superseded it.
      await prisma.email.updateMany({
        where: { id: email.id, folder: updates.folder, remoteFolder: email.remoteFolder, uid: email.uid, uidValidity: email.uidValidity },
        data: { folder: email.remoteFolder, labelsJson: JSON.stringify([email.remoteFolder]) },
      })
    }
    const message = error instanceof Error ? error.message : 'Remote state sync failed'
    await prisma.syncLog.create({
      data: {
        accountId: email.accountId,
        mode: 'state',
        status: 'error',
        message,
        startedAt: new Date(),
        endedAt: new Date(),
      },
    }).catch(() => undefined)

    if (options.enqueueOnFailure !== false) {
      await enqueueRetryJob({
        type: 'mail.remoteState',
        dedupeKey: `mail.remoteState:${emailId}:${JSON.stringify(updates)}`,
        accountId: email.accountId,
        targetType: 'email',
        targetId: emailId,
        payload: updates,
        summary: {
          subject: email.subject,
          folder: updates.folder,
          isRead: updates.isRead,
          isFlagged: updates.isFlagged,
          isDeleted: updates.isDeleted,
        },
        lastError: message,
      }).catch(() => undefined)
    }

    return { ok: false, error: message }
  }
}

export async function markEmailsReadRemoteBatch(
  entries: Array<{ accountId: string; folder: string; uid: number; remoteFolder?: string | null; uidValidity?: string }>,
) {
  const unconfirmed = new Set<string>()
  const byAccount = new Map<string, Map<string, number[]>>()
  for (const entry of entries) {
    if (!entry.uid || entry.uid <= 0) continue
    let folderMap = byAccount.get(entry.accountId)
    if (!folderMap) {
      folderMap = new Map()
      byAccount.set(entry.accountId, folderMap)
    }
    if (!entry.remoteFolder || !entry.uidValidity) {
      unconfirmed.add(entry.accountId)
      continue
    }
    const normalizedFolder = JSON.stringify([normalizeMailboxPath(entry.remoteFolder), entry.uidValidity])
    const uids = folderMap.get(normalizedFolder) ?? []
    uids.push(entry.uid)
    folderMap.set(normalizedFolder, uids)
  }

  let syncedCount = 0
  const errors: Array<{ accountId: string; email?: string; error: string }> = []

  for (const [accountId, folderMap] of byAccount.entries()) {
    const account = await prisma.account.findUnique({ where: { id: accountId } })
    if (!account || isDemoAccount(account) || account.status === 'disabled' || !account.syncEnabled) {
      continue
    }

    if (unconfirmed.has(accountId)) {
      errors.push({ accountId, email: account.email, error: '有邮件的远端标识待同步，请同步后再批量标记' })
      continue
    }

    let client: ImapFlow | null = null
    try {
      client = await createImapClient(account)
      await client.connect()
      const imapClient = client as unknown as {
        messageFlagsAdd: (range: string, flags: string[], options: { uid: boolean }) => Promise<unknown>
      }

      for (const [key, rawUids] of folderMap.entries()) {
        const [folder, validity] = JSON.parse(key) as [string, string]
        const uniqueUids = [...new Set(rawUids)].sort((a, b) => a - b)
        if (!uniqueUids.length) continue
        const mailbox = await client.mailboxOpen(folder)
        if (String(mailbox.uidValidity) !== validity) throw new Error('文件夹 UIDVALIDITY 已变更，请重新同步')
        const chunkSize = 200
        for (let i = 0; i < uniqueUids.length; i += chunkSize) {
          const chunk = uniqueUids.slice(i, i + chunkSize)
          await imapClient.messageFlagsAdd(chunk.join(','), ['\\Seen'], { uid: true })
          syncedCount += chunk.length
        }
      }

      await safeCloseImapClient(client)
      client = null
    } catch (error) {
      await safeCloseImapClient(client)
      client = null
      const message = error instanceof Error ? error.message : 'Remote mark-all-read failed'
      errors.push({ accountId, email: account.email, error: message })
      await prisma.syncLog.create({
        data: {
          accountId,
          mode: 'state',
          status: 'error',
          message,
          startedAt: new Date(),
          endedAt: new Date(),
        },
      }).catch(() => undefined)
    }
  }

  return { syncedCount, errors }
}

function normalizeMailboxPath(folder?: string | null) {
  return folder?.toLowerCase() === 'inbox' ? 'INBOX' : folder || 'INBOX'
}

function normalizeSyncFolderPath(folder?: string) {
  if (typeof folder === 'undefined') {
    return 'INBOX'
  }

  const normalized = normalizeMailboxFolder(folder)
  return normalized.toLowerCase() === 'inbox' ? 'INBOX' : normalized
}

function hasImapFlag(flags: Iterable<unknown> | undefined, expectedFlag: string) {
  const expected = expectedFlag.toLowerCase()
  return Array.from(flags ?? []).some((flag) => typeof flag === 'string' && flag.toLowerCase() === expected)
}

function normalizeMessageReferences(value: unknown) {
  const references = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\s+/)
      : []

  return references
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 50)
}

async function resolveMoveTarget(client: ImapFlow, folder: string) {
  if (folder.toLowerCase() !== 'archive') {
    return folder
  }

  const folders = await client.list()
  return resolveSpecialFolder(folders, 'archive') || 'Archive'
}

export function withBodyFallback<T extends {
  bodyText?: string
  bodyHtml?: string
}>(input: T): T {
  const text = input.bodyText || stripHtml(input.bodyHtml || '')
  const html = input.bodyHtml || textToHtmlBlocks(text)
  return {
    ...input,
    ...(text ? { bodyText: text } : {}),
    ...(html ? { bodyHtml: html } : {}),
  }
}

async function appendSentMessage(account: Account, input: {
  to: string
  cc?: string
  bcc?: string
  subject: string
  bodyText?: string
  bodyHtml?: string
  attachments?: OutgoingAttachment[]
  inReplyTo?: string
  references?: string[]
}, info: SentMessageInfo): Promise<{
  ok: boolean
  folder?: string
  skipped?: boolean
  reason?: string
  error?: string
}> {
  if (isDemoAccount(account)) {
    return { ok: false, skipped: true, reason: 'demo-account', error: 'Demo account does not append sent messages' }
  }
  if (account.status === 'disabled') {
    return { ok: false, skipped: true, reason: 'disabled-account', error: 'Disabled account does not append sent messages' }
  }

  if (!account.host || !account.port || !account.username) {
    return { ok: false, skipped: true, reason: 'imap-not-configured', error: 'IMAP settings are incomplete' }
  }

  const client = await createImapClient(account)
  try {
    await client.connect()
    const folders = await client.list()
    const sentFolder = resolveSpecialFolder(folders, 'sent') || 'Sent'
    const raw = buildRawMessage(account, input, info.messageId)
    const imapClient = client as unknown as {
      append: (path: string, content: Buffer, flags?: string[], idate?: Date) => Promise<unknown>
    }

    await imapClient.append(sentFolder, raw, ['\\Seen'], new Date())
    return { ok: true, folder: sentFolder }
  } finally {
    await safeCloseImapClient(client)
  }
}

function buildRawMessage(account: Account, input: {
  to: string
  cc?: string
  bcc?: string
  subject: string
  bodyText?: string
  bodyHtml?: string
  attachments?: OutgoingAttachment[]
  inReplyTo?: string
  references?: string[]
}, messageId?: string) {
  const alternativeBoundary = `koi-alt-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const mixedBoundary = `koi-mixed-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const from = formatAddressHeader(account.email, account.displayName || undefined)
  const safeMessageId = messageId ? sanitizeMessageId(messageId) : ''
  const hasAttachments = Boolean(input.attachments?.length)
  const headers = [
    `From: ${from}`,
    `To: ${formatAddressListHeader(input.to)}`,
    input.cc ? `Cc: ${formatAddressListHeader(input.cc)}` : '',
    input.bcc ? `Bcc: ${formatAddressListHeader(input.bcc)}` : '',
    `Subject: ${encodeHeaderText(input.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    safeMessageId ? `Message-ID: ${safeMessageId}` : '',
    input.inReplyTo ? `In-Reply-To: ${sanitizeHeaderValue(input.inReplyTo)}` : '',
    input.references?.length ? `References: ${input.references.map(sanitizeHeaderValue).join(' ')}` : '',
    'MIME-Version: 1.0',
    hasAttachments
      ? `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`
      : `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
  ].filter(Boolean)

  const text = input.bodyText || stripHtml(input.bodyHtml || '')
  const html = input.bodyHtml || textToHtmlBlocks(text)
  const alternativeBody = [
    `--${alternativeBoundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    text,
    `--${alternativeBoundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    html,
    `--${alternativeBoundary}--`,
    '',
  ]
  const body = hasAttachments
    ? [
        `--${mixedBoundary}`,
        `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
        '',
        ...alternativeBody,
        ...(input.attachments ?? []).flatMap((attachment) => [
          `--${mixedBoundary}`,
          `Content-Type: ${attachment.contentType}; name="${escapeMimeParameter(attachment.filename)}"`,
          'Content-Transfer-Encoding: base64',
          `Content-Disposition: attachment; filename="${escapeMimeParameter(attachment.filename)}"`,
          '',
          attachment.content.toString('base64').replace(/.{1,76}/g, '$&\r\n').trim(),
        ]),
        `--${mixedBoundary}--`,
        '',
      ]
    : alternativeBody

  return Buffer.from([...headers, '', ...body].join('\r\n'), 'utf8')
}

function formatAddressListHeader(value: string) {
  return value
    .split(',')
    .map((part) => formatMailboxHeader(part.trim()))
    .filter(Boolean)
    .join(', ')
}

function escapeMimeParameter(value: string) {
  return sanitizeHeaderValue(value).replace(/["\\]/g, '_')
}

function formatMailboxHeader(value: string) {
  const match = value.match(/^(.*?)<([^<>]+)>$/)
  if (match) {
    return formatAddressHeader(match[2].trim(), match[1].trim() || undefined)
  }

  return sanitizeHeaderValue(value)
}

function formatAddressHeader(address: string, name?: string) {
  const safeAddress = sanitizeHeaderValue(address)
  if (!name) {
    return safeAddress
  }

  return `${encodeHeaderPhrase(name)} <${safeAddress}>`
}

function encodeHeaderPhrase(value: string) {
  const normalized = sanitizeHeaderValue(value)
  if (!/[^\x20-\x7e]/.test(normalized)) {
    return quoteHeaderPhraseIfNeeded(normalized)
  }

  return `=?UTF-8?B?${Buffer.from(normalized, 'utf8').toString('base64')}?=`
}

function encodeHeaderText(value: string) {
  const normalized = sanitizeHeaderValue(value)
  if (!/[^\x20-\x7e]/.test(normalized)) {
    return normalized
  }

  return `=?UTF-8?B?${Buffer.from(normalized, 'utf8').toString('base64')}?=`
}

function quoteHeaderPhraseIfNeeded(value: string) {
  if (!/[()<>@,;:\\".[\]\s]/.test(value)) {
    return value
  }

  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function sanitizeHeaderValue(value: string) {
  return value.replace(/[\r\n]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim()
}

function sanitizeMessageId(value: string) {
  const normalized = sanitizeHeaderValue(value)
  if (/^<[^<>\s]+>$/.test(normalized)) {
    return normalized
  }
  if (/^[^<>\s]+$/.test(normalized)) {
    return `<${normalized}>`
  }

  return ''
}

function resolveSpecialFolder(folders: RemoteMailboxFolder[], purpose: 'archive' | 'sent') {
  const specialUses = purpose === 'sent' ? ['\\Sent'] : ['\\Archive', '\\All']
  const fallbackNames = purpose === 'sent'
    ? ['sent', 'sent mail', 'sent messages', 'sent items']
    : ['archive', 'archives', 'all mail']

  return folders.find((folder) => folder.specialUse && specialUses.includes(folder.specialUse))?.path
    || folders.find((folder) => folderHasAnyName(folder, fallbackNames))?.path
}

function inferFolderRole(folder: RemoteMailboxFolder) {
  if (folder.specialUse === '\\Inbox' || folder.path.toLowerCase() === 'inbox') return 'inbox'
  if (folder.specialUse === '\\Sent' || folderHasAnyName(folder, ['sent', 'sent mail', 'sent messages', 'sent items', '已发送', '已发送邮件', '已寄出'])) return 'sent'
  if (folder.specialUse === '\\Archive' || folderHasAnyName(folder, ['archive', 'archives'])) return 'archive'
  if (folder.specialUse === '\\All' || folderHasAnyName(folder, ['all mail'])) return 'all'
  if (folder.specialUse === '\\Drafts' || folderHasAnyName(folder, ['drafts'])) return 'drafts'
  if (folder.specialUse === '\\Trash' || folderHasAnyName(folder, ['trash', 'deleted items', 'deleted messages'])) return 'trash'
  if (folder.specialUse === '\\Junk' || folderHasAnyName(folder, ['spam', 'junk', 'junk email'])) return 'junk'

  return 'folder'
}

function folderHasAnyName(folder: RemoteMailboxFolder, names: string[]) {
  const values = [folder.path, folder.name].filter((value): value is string => Boolean(value))

  return values.some((value) => {
    const normalized = value.toLowerCase()
    return names.some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))
  })
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/g, '').trim()
}

function formatParsedAddresses(value: { text: string } | Array<{ text: string }> | undefined) {
  if (!value) return ''
  return Array.isArray(value) ? value.map((item) => item.text).filter(Boolean).join(', ') : value.text
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * 纯文本转 HTML，必须与前端 compose-utils.ts 的 textToHtml 同规则：
 * 空行分段、段内单换行转 <br>。否则只传 bodyText 的入口（回复小窗、Agent 发信）
 * 生成的 HTML 会把换行折叠成空格，而收件客户端优先渲染 HTML alternative。
 */
export function textToHtmlBlocks(value: string) {
  const normalized = value.replace(/\r\n?/g, '\n').trim()
  const escaped = escapeHtml(normalized)
  if (!escaped) return ''
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`)
    .join('')
}

function buildSnippet(textBody: string, htmlBody: string) {
  return truncateValue(textBody || stripHtml(htmlBody), 240)
}

function truncateValue(value: string, maxLength: number) {
  return value.length > maxLength ? value.slice(0, maxLength) : value
}

export async function listFolders(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  const localFolders = async () => {
    const folders = await prisma.email.findMany({
      where: { accountId },
      distinct: ['folder'],
      orderBy: { folder: 'asc' },
      select: { folder: true },
    })

    return folders.map(({ folder }) => {
      const specialUse = folder.toLowerCase() === 'inbox' ? '\\Inbox' : undefined
      return {
        path: folder,
        name: folder,
        delimiter: '/',
        flags: [],
        specialUse,
        role: inferFolderRole({ path: folder, name: folder, specialUse }),
        source: 'local',
      }
    })
  }

  if (account.status === 'demo') {
    return await localFolders()
  }

  const client = await createImapClient(account)

  try {
    await client.connect()
    const folders = await client.list()

    return folders.map((folder) => ({
      path: folder.path,
      name: folder.name,
      delimiter: folder.delimiter,
      flags: Array.from(folder.flags ?? []),
      specialUse: folder.specialUse,
      role: inferFolderRole(folder),
      source: 'remote',
    }))
  } catch (error) {
    const local = await localFolders()
    if (local.length) {
      return local
    }
    throw error
  } finally {
    await safeCloseImapClient(client)
  }
}

export async function getSyncLogs(accountId?: string) {
  return await prisma.syncLog.findMany({
    where: accountId ? { accountId } : {},
    orderBy: { startedAt: 'desc' },
    take: 50,
    include: {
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
}

export { createImapClient }
