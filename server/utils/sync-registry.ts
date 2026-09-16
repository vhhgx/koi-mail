import { randomUUID } from 'node:crypto'
import { prisma } from './prisma.js'

type SyncRun = {
  accountId: string
  folder: string
  mode: string
  startedAt: Date
  skippedOverlaps: number
}

const globalForSyncRegistry = globalThis as unknown as {
  mailSyncRuns?: Map<string, SyncRun>
  mailSyncOwnerId?: string
}

const syncRuns = globalForSyncRegistry.mailSyncRuns ?? new Map<string, SyncRun>()
globalForSyncRegistry.mailSyncRuns = syncRuns
const syncOwnerId = globalForSyncRegistry.mailSyncOwnerId ?? randomUUID()
globalForSyncRegistry.mailSyncOwnerId = syncOwnerId
const SYNC_LEASE_TTL_MS = 2 * 60 * 60 * 1000

export function getSyncLockKey(accountId: string, folder: string) {
  return `${accountId}:${folder}`
}

export async function tryStartSyncRun(accountId: string, folder: string, mode: string) {
  const key = getSyncLockKey(accountId, folder)
  const existing = syncRuns.get(key)

  if (existing) {
    existing.skippedOverlaps += 1
    return {
      started: false as const,
      existing: serializeSyncRun(existing),
    }
  }

  const startedAt = new Date()
  const run: SyncRun = {
    accountId,
    folder,
    mode,
    startedAt,
    skippedOverlaps: 0,
  }

  await prisma.syncLease.deleteMany({
    where: { key, expiresAt: { lte: startedAt } },
  })
  try {
    await prisma.syncLease.create({
      data: {
        key,
        ownerId: syncOwnerId,
        accountId,
        folder,
        mode,
        startedAt,
        expiresAt: new Date(startedAt.getTime() + SYNC_LEASE_TTL_MS),
      },
    })
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    const lease = await prisma.syncLease.findUnique({ where: { key } })
    return {
      started: false as const,
      existing: lease
        ? {
            accountId: lease.accountId,
            folder: lease.folder,
            mode: lease.mode,
            startedAt: lease.startedAt,
            skippedOverlaps: 0,
          }
        : serializeSyncRun(run),
    }
  }

  syncRuns.set(key, run)

  return {
    started: true as const,
    key,
    run: serializeSyncRun(run),
  }
}

export async function finishSyncRun(key: string) {
  syncRuns.delete(key)
  await prisma.syncLease.deleteMany({ where: { key, ownerId: syncOwnerId } }).catch(() => undefined)
}

export function clearAccountSyncRuns(accountId: string) {
  const removed = []
  for (const [key, run] of syncRuns.entries()) {
    if (run.accountId === accountId) {
      removed.push(serializeSyncRun(run))
      syncRuns.delete(key)
    }
  }

  void prisma.syncLease.deleteMany({ where: { accountId, ownerId: syncOwnerId } }).catch(() => undefined)

  return removed
}

export function listSyncRuns(accountId?: string) {
  return Array.from(syncRuns.values())
    .filter((run) => !accountId || run.accountId === accountId)
    .map(serializeSyncRun)
}

export function getAccountSyncRun(accountId: string) {
  return listSyncRuns(accountId)[0] ?? null
}

function serializeSyncRun(run: SyncRun) {
  return {
    accountId: run.accountId,
    folder: run.folder,
    mode: run.mode,
    startedAt: run.startedAt,
    skippedOverlaps: run.skippedOverlaps,
  }
}

function isUniqueConstraintError(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
}
