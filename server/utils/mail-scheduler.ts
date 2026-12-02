import { syncAllAccounts } from './real-mail.js'
import { getCachedSystemSettings } from './system-settings.js'
import { prisma } from './prisma.js'
import { emitMailEvent } from './mail-events.js'

type SchedulerRunStatus = 'success' | 'error' | 'skipped'

type SchedulerState = {
  enabled: boolean
  intervalMs: number
  tickIntervalMs: number
  startedAt?: Date
  lastRunStartedAt?: Date
  lastRunEndedAt?: Date
  nextRunAt?: Date
  running: boolean
  lastStatus?: SchedulerRunStatus
  lastError?: string
  lastResultCount?: number
  skippedOverlaps: number
  timer?: NodeJS.Timeout
}

const MIN_INTERVAL_MS = 30 * 1000

const globalForScheduler = globalThis as unknown as {
  mailSchedulerState?: SchedulerState
}

const scheduler = globalForScheduler.mailSchedulerState ?? {
  enabled: false,
  intervalMs: getConfiguredIntervalMs(),
  tickIntervalMs: getConfiguredIntervalMs(),
  running: false,
  skippedOverlaps: 0,
}
globalForScheduler.mailSchedulerState = scheduler

export function startMailScheduler() {
  scheduler.intervalMs = getConfiguredIntervalMs()

  if (process.env.DISABLE_MAIL_SCHEDULER === 'true') {
    stopMailScheduler()
    scheduler.enabled = false
    scheduler.nextRunAt = undefined
    return serializeMailSchedulerState()
  }

  scheduler.enabled = true
  scheduler.startedAt = scheduler.startedAt ?? new Date()
  void scheduleNextRun()

  return serializeMailSchedulerState()
}

export function stopMailScheduler() {
  if (scheduler.timer) {
    clearTimeout(scheduler.timer)
    scheduler.timer = undefined
  }

  scheduler.enabled = false
  scheduler.nextRunAt = undefined
  return serializeMailSchedulerState()
}

export async function runScheduledSync() {
  scheduler.intervalMs = getConfiguredIntervalMs()
  scheduler.timer = undefined
  scheduler.nextRunAt = undefined

  if (!scheduler.enabled || process.env.DISABLE_MAIL_SCHEDULER === 'true') {
    scheduler.enabled = false
    scheduler.lastStatus = 'skipped'
    return serializeMailSchedulerState()
  }

  if (scheduler.running) {
    scheduler.skippedOverlaps += 1
    scheduler.lastStatus = 'skipped'
    return serializeMailSchedulerState()
  }

  scheduler.running = true
  scheduler.lastRunStartedAt = new Date()
  scheduler.lastError = undefined

  try {
    const results = await syncAllAccounts('scheduled')
    scheduler.lastStatus = 'success'
    scheduler.lastResultCount = results.length
    for (const item of results) {
      if (item && typeof item === 'object' && 'accountId' in item && typeof item.accountId === 'string') {
        const newCount = 'newCount' in item && typeof item.newCount === 'number' ? item.newCount : 0
        if (newCount > 0) {
          emitMailEvent({ type: 'synced', accountId: item.accountId, newCount })
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Scheduled sync failed'
    scheduler.lastStatus = 'error'
    scheduler.lastError = message
    console.error('[mail-sync] scheduled sync failed', error)
  } finally {
    scheduler.running = false
    scheduler.lastRunEndedAt = new Date()
    if (scheduler.enabled) await scheduleNextRun()
  }

  return serializeMailSchedulerState()
}

export function getMailSchedulerState() {
  scheduler.intervalMs = getConfiguredIntervalMs()
  const active = process.env.DISABLE_MAIL_SCHEDULER !== 'true'
    && scheduler.enabled
    && (Boolean(scheduler.timer) || scheduler.running)

  return {
    ...serializeMailSchedulerState(),
    enabled: active,
    nextRunAt: active ? scheduler.nextRunAt : undefined,
  }
}

function serializeMailSchedulerState() {
  return {
    enabled: scheduler.enabled,
    intervalMs: scheduler.intervalMs,
    tickIntervalMs: scheduler.tickIntervalMs,
    startedAt: scheduler.startedAt,
    lastRunStartedAt: scheduler.lastRunStartedAt,
    lastRunEndedAt: scheduler.lastRunEndedAt,
    nextRunAt: scheduler.nextRunAt,
    running: scheduler.running,
    lastStatus: scheduler.lastStatus,
    lastError: scheduler.lastError,
    lastResultCount: scheduler.lastResultCount,
    skippedOverlaps: scheduler.skippedOverlaps,
  }
}

async function scheduleNextRun() {
  if (!scheduler.enabled || process.env.DISABLE_MAIL_SCHEDULER === 'true') return

  const accountOverrides = await prisma.account.findMany({
    where: {
      syncEnabled: true,
      status: { not: 'disabled' },
      syncIntervalMs: { not: null },
    },
    select: { syncIntervalMs: true },
  }).catch(() => [])
  scheduler.intervalMs = getConfiguredIntervalMs()
  scheduler.tickIntervalMs = Math.max(MIN_INTERVAL_MS, Math.min(
    scheduler.intervalMs,
    ...accountOverrides.map((account) => account.syncIntervalMs ?? scheduler.intervalMs),
  ))

  if (scheduler.timer) clearTimeout(scheduler.timer)
  scheduler.nextRunAt = new Date(Date.now() + scheduler.tickIntervalMs)
  scheduler.timer = setTimeout(() => {
    runScheduledSync().catch((error) => {
      console.error('[mail-sync] scheduled sync failed', error)
    })
  }, scheduler.tickIntervalMs)
  scheduler.timer.unref?.()
}

function getConfiguredIntervalMs() {
  const raw = getCachedSystemSettings().syncIntervalMs
  if (!Number.isFinite(raw) || raw < MIN_INTERVAL_MS) {
    return 5 * 60 * 1000
  }

  return Math.floor(raw)
}
