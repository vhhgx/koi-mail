type SyncRun = {
  accountId: string
  folder: string
  mode: string
  startedAt: Date
  skippedOverlaps: number
}

const globalForSyncRegistry = globalThis as unknown as {
  mailSyncRuns?: Map<string, SyncRun>
}

const syncRuns = globalForSyncRegistry.mailSyncRuns ?? new Map<string, SyncRun>()
globalForSyncRegistry.mailSyncRuns = syncRuns

export function getSyncLockKey(accountId: string, folder: string) {
  return `${accountId}:${folder}`
}

export function tryStartSyncRun(accountId: string, folder: string, mode: string) {
  const key = getSyncLockKey(accountId, folder)
  const existing = syncRuns.get(key)

  if (existing) {
    existing.skippedOverlaps += 1
    return {
      started: false as const,
      existing: serializeSyncRun(existing),
    }
  }

  const run: SyncRun = {
    accountId,
    folder,
    mode,
    startedAt: new Date(),
    skippedOverlaps: 0,
  }

  syncRuns.set(key, run)

  return {
    started: true as const,
    key,
    run: serializeSyncRun(run),
  }
}

export function finishSyncRun(key: string) {
  syncRuns.delete(key)
}

export function clearAccountSyncRuns(accountId: string) {
  const removed = []
  for (const [key, run] of syncRuns.entries()) {
    if (run.accountId === accountId) {
      removed.push(serializeSyncRun(run))
      syncRuns.delete(key)
    }
  }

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
