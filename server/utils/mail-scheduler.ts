import { syncAllAccounts } from './real-mail'
import { getCachedSystemSettings } from './system-settings'

type SchedulerRunStatus = 'success' | 'error' | 'skipped'

type SchedulerState = {
  enabled: boolean
  intervalMs: number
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

  if (scheduler.timer) {
    scheduler.enabled = true
    scheduler.nextRunAt = scheduler.nextRunAt ?? new Date(Date.now() + scheduler.intervalMs)
    return serializeMailSchedulerState()
  }

  scheduler.enabled = true
  scheduler.startedAt = scheduler.startedAt ?? new Date()
  scheduler.nextRunAt = new Date(Date.now() + scheduler.intervalMs)

  scheduler.timer = setInterval(() => {
    runScheduledSync().catch((error) => {
      console.error('[mail-sync] scheduled sync failed', error)
    })
  }, scheduler.intervalMs)
  scheduler.timer.unref?.()

  return serializeMailSchedulerState()
}

export function stopMailScheduler() {
  if (scheduler.timer) {
    clearInterval(scheduler.timer)
    scheduler.timer = undefined
  }

  scheduler.enabled = false
  scheduler.nextRunAt = undefined
  return serializeMailSchedulerState()
}

export async function runScheduledSync() {
  scheduler.intervalMs = getConfiguredIntervalMs()
  scheduler.nextRunAt = new Date(Date.now() + scheduler.intervalMs)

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
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Scheduled sync failed'
    scheduler.lastStatus = 'error'
    scheduler.lastError = message
    console.error('[mail-sync] scheduled sync failed', error)
  } finally {
    scheduler.running = false
    scheduler.lastRunEndedAt = new Date()
    scheduler.nextRunAt = new Date(Date.now() + scheduler.intervalMs)
  }

  return serializeMailSchedulerState()
}

export function getMailSchedulerState() {
  scheduler.intervalMs = getConfiguredIntervalMs()
  scheduler.enabled = process.env.DISABLE_MAIL_SCHEDULER !== 'true' && Boolean(scheduler.timer)

  if (!scheduler.enabled) {
    scheduler.nextRunAt = undefined
  }

  return serializeMailSchedulerState()
}

function serializeMailSchedulerState() {
  return {
    enabled: scheduler.enabled,
    intervalMs: scheduler.intervalMs,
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

function getConfiguredIntervalMs() {
  const raw = getCachedSystemSettings().syncIntervalMs
  if (!Number.isFinite(raw) || raw < MIN_INTERVAL_MS) {
    return 5 * 60 * 1000
  }

  return Math.floor(raw)
}
