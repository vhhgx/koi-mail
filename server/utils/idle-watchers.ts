import type { ImapFlow } from 'imapflow'
import { prisma } from './prisma.js'
import { createImapClient, isDemoAccount, syncAccount } from './real-mail.js'
import { createApiError } from './route-errors.js'
import { emitMailEvent } from './mail-events.js'

type WatcherStatus = 'starting' | 'idle' | 'reconnecting' | 'stopped' | 'error'

type WatcherState = {
  accountId: string
  status: WatcherStatus
  startedAt: Date
  lastEventAt?: Date
  lastError?: string
  reconnectAttempts: number
  stopRequested: boolean
  client?: ImapFlow
}

type StoppedWatcherResult = {
  accountId: string
  status: 'stopped'
  startedAt: Date
  skipped: true
  reason: string
}

const globalForWatchers = globalThis as unknown as {
  mailIdleWatchers?: Map<string, WatcherState>
}

const watchers = globalForWatchers.mailIdleWatchers ?? new Map<string, WatcherState>()
globalForWatchers.mailIdleWatchers = watchers

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function serializeWatcher(state: WatcherState) {
  return {
    accountId: state.accountId,
    status: state.status,
    startedAt: state.startedAt,
    lastEventAt: state.lastEventAt,
    lastError: state.lastError,
    reconnectAttempts: state.reconnectAttempts,
  }
}

export function listIdleWatchers() {
  return Array.from(watchers.values()).map(serializeWatcher)
}

export async function startIdleWatcher(accountId: string) {
  if (process.env.DISABLE_MAIL_IDLE_WATCHERS === 'true') {
    await stopIdleWatcher(accountId)
    return stoppedWatcher(accountId, 'idle-watchers-disabled')
  }

  const account = await prisma.account.findUnique({ where: { id: accountId } })
  if (!account) {
    throw createApiError(404, 'ACCOUNT_NOT_FOUND', '邮箱账号不存在')
  }
  if (!account.idleEnabled) {
    await stopIdleWatcher(accountId)
    return stoppedWatcher(accountId, 'idle-disabled')
  }
  if (!account.syncEnabled) {
    await stopIdleWatcher(accountId)
    return stoppedWatcher(accountId, 'sync-disabled')
  }
  if (account.status === 'disabled') {
    await stopIdleWatcher(accountId)
    return stoppedWatcher(accountId, 'disabled-account')
  }
  if (isDemoAccount(account)) {
    await stopIdleWatcher(accountId)
    return stoppedWatcher(accountId, 'demo-account')
  }

  const existing = watchers.get(accountId)
  if (existing && existing.status !== 'stopped' && !existing.stopRequested) {
    return serializeWatcher(existing)
  }

  const state: WatcherState = {
    accountId,
    status: 'starting',
    startedAt: new Date(),
    reconnectAttempts: 0,
    stopRequested: false,
  }
  watchers.set(accountId, state)
  runWatcher(state).catch((error) => {
    state.status = 'error'
    state.lastError = error instanceof Error ? error.message : 'Watcher failed'
  })

  return serializeWatcher(state)
}

function stoppedWatcher(accountId: string, reason: string): StoppedWatcherResult {
  return {
    accountId,
    status: 'stopped',
    startedAt: new Date(),
    skipped: true,
    reason,
  }
}

export async function stopIdleWatcher(accountId: string) {
  const state = watchers.get(accountId)
  if (!state) {
    return { accountId, status: 'stopped' }
  }

  state.stopRequested = true
  state.status = 'stopped'

  if (state.client) {
    try {
      await state.client.logout()
    } catch {
      // The connection can already be closed during reconnect.
    }
  }

  watchers.delete(accountId)
  return { accountId, status: 'stopped' }
}

export async function startAllIdleWatchers() {
  if (process.env.DISABLE_MAIL_IDLE_WATCHERS === 'true') {
    await stopAllIdleWatchers()
    return []
  }

  const accounts = await prisma.account.findMany({
    where: {
      idleEnabled: true,
      syncEnabled: true,
      status: { in: ['connected', 'error'] },
      NOT: [
        { password: 'encrypted-demo-token' },
      ],
    },
  })

  const started = []
  for (const account of accounts) {
    started.push(await startIdleWatcher(account.id))
  }
  return started
}

export async function stopAllIdleWatchers() {
  const accountIds = Array.from(watchers.keys())
  await Promise.all(accountIds.map((accountId) => stopIdleWatcher(accountId)))
}

async function runWatcher(state: WatcherState) {
  while (!state.stopRequested) {
    try {
      state.status = state.reconnectAttempts > 0 ? 'reconnecting' : 'starting'

      const account = await prisma.account.findUnique({ where: { id: state.accountId } })
      if (!account || !account.idleEnabled || !account.syncEnabled || account.status === 'disabled' || isDemoAccount(account)) {
        state.status = 'stopped'
        watchers.delete(state.accountId)
        return
      }

      const client = await createImapClient(account)
      state.client = client
      client.on('error', (error) => {
        state.lastError = error instanceof Error ? error.message : 'IMAP watcher connection failed'
      })
      await client.connect()
      await client.mailboxOpen('INBOX')
      state.status = 'idle'
      state.lastError = undefined
      state.reconnectAttempts = 0

      let syncInFlight = false
      let syncPending = false

      const triggerIdleSync = async () => {
        if (syncInFlight) {
          syncPending = true
          return
        }
        syncInFlight = true
        try {
          do {
            syncPending = false
            state.lastEventAt = new Date()
            const result = await syncAccount(state.accountId, 'idle')
            const newCount = typeof result?.newCount === 'number' ? result.newCount : 1
            emitMailEvent({ type: 'synced', accountId: state.accountId, newCount })
          } while (syncPending && !state.stopRequested)
        } catch (error) {
          state.lastError = error instanceof Error ? error.message : 'IDLE sync failed'
        } finally {
          syncInFlight = false
        }
      }

      client.on('exists', () => {
        void triggerIdleSync()
      })

      while (!state.stopRequested) {
        if (!client.usable) {
          throw new Error('IMAP IDLE connection closed')
        }
        const idle = (client as unknown as { idle?: () => Promise<unknown> }).idle
        if (idle) {
          // Bound each IDLE cycle to 120s so NAT/Chinese IMAP servers cannot silently half-close the socket.
          await Promise.race([
            idle.call(client),
            delay(120_000),
          ])
          if (!state.stopRequested && client.usable) {
            await client.noop().catch(() => {
              throw new Error('IMAP keepalive NOOP failed')
            })
          }
        } else {
          await delay(30_000)
          if (!state.stopRequested) {
            await triggerIdleSync()
          }
        }
      }
    } catch (error) {
      if (state.stopRequested) {
        break
      }

      const message = error instanceof Error ? error.message : 'Idle watcher failed'
      state.status = 'reconnecting'
      state.lastError = message
      state.reconnectAttempts += 1

      await prisma.account.update({
        where: { id: state.accountId },
        data: {
          status: 'error',
          lastError: message,
        },
      }).catch(() => undefined)

      await prisma.syncLog.create({
        data: {
          accountId: state.accountId,
          mode: 'idle',
          status: 'error',
          message,
          startedAt: new Date(),
          endedAt: new Date(),
        },
      }).catch(() => undefined)

      const backoffMs = Math.min(60_000, 2 ** Math.min(state.reconnectAttempts, 6) * 1000)
      await delay(backoffMs)
    } finally {
      if (state.client) {
        try {
          await state.client.logout()
        } catch {
          // Best effort cleanup.
        }
        state.client = undefined
      }
    }
  }

  state.status = 'stopped'
  watchers.delete(state.accountId)
}
