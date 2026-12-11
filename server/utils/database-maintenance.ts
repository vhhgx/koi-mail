import { prisma } from './prisma.js'
import { cleanupOrphanedAttachmentFiles } from './attachments.js'

const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000

const globalForMaintenance = globalThis as unknown as {
  databaseMaintenanceTimer?: NodeJS.Timeout
}

export function startDatabaseMaintenance() {
  if (globalForMaintenance.databaseMaintenanceTimer) return
  void runDatabaseMaintenance().catch((error) => {
    console.error('[database-maintenance] cleanup failed', error)
  })
  const timer = setInterval(() => {
    void runDatabaseMaintenance().catch((error) => {
      console.error('[database-maintenance] cleanup failed', error)
    })
  }, MAINTENANCE_INTERVAL_MS)
  timer.unref?.()
  globalForMaintenance.databaseMaintenanceTimer = timer
}

export function stopDatabaseMaintenance() {
  if (!globalForMaintenance.databaseMaintenanceTimer) return
  clearInterval(globalForMaintenance.databaseMaintenanceTimer)
  globalForMaintenance.databaseMaintenanceTimer = undefined
}

export async function runDatabaseMaintenance(now = new Date()) {
  const loginAttemptCutoff = daysBefore(now, readRetentionDays('LOGIN_ATTEMPT_RETENTION_DAYS', 30))
  const syncLogCutoff = daysBefore(now, readRetentionDays('SYNC_LOG_RETENTION_DAYS', 90))
  const agentOperationCutoff = daysBefore(now, readRetentionDays('AGENT_OPERATION_RETENTION_DAYS', 90))
  const remoteImageCutoff = daysBefore(now, readRetentionDays('REMOTE_IMAGE_CACHE_RETENTION_DAYS', 30))
  const auditLogCutoff = daysBefore(now, readRetentionDays('AUDIT_LOG_RETENTION_DAYS', 365))
  const revokedSessionCutoff = daysBefore(now, readRetentionDays('REVOKED_SESSION_RETENTION_DAYS', 30))

  const [sessions, loginAttempts, syncLogs, agentOperations, remoteImages, auditLogs, idempotencyRecords, syncLeases] = await prisma.$transaction([
    prisma.session.deleteMany({
      where: {
        OR: [
          { expiresAt: { lte: now } },
          { revokedAt: { not: null, lte: revokedSessionCutoff } },
        ],
      },
    }),
    prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: loginAttemptCutoff } } }),
    prisma.syncLog.deleteMany({ where: { startedAt: { lt: syncLogCutoff } } }),
    prisma.agentOperation.deleteMany({
      where: {
        requestedAt: { lt: agentOperationCutoff },
        OR: [
          { status: { in: ['cancelled', 'expired', 'executed', 'failed'] } },
          { expiresAt: { lte: now } },
        ],
      },
    }),
    prisma.remoteImageCache.deleteMany({ where: { updatedAt: { lt: remoteImageCutoff } } }),
    prisma.auditLog.deleteMany({ where: { createdAt: { lt: auditLogCutoff } } }),
    prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.syncLease.deleteMany({ where: { expiresAt: { lte: now } } }),
  ])
  const attachmentFiles = await cleanupOrphanedAttachmentFiles({ now })
  const remoteImagesEvicted = await evictRemoteImageCacheOverflow(
    readRetentionBytes('REMOTE_IMAGE_CACHE_MAX_BYTES', 256 * 1024 * 1024),
  )

  return {
    sessions: sessions.count,
    loginAttempts: loginAttempts.count,
    syncLogs: syncLogs.count,
    agentOperations: agentOperations.count,
    remoteImages: remoteImages.count,
    remoteImagesEvicted,
    auditLogs: auditLogs.count,
    idempotencyRecords: idempotencyRecords.count,
    syncLeases: syncLeases.count,
    attachmentFiles: attachmentFiles.removedFiles,
    attachmentBytes: attachmentFiles.removedBytes,
  }
}

/**
 * 图片缓存按 TTL 清理不足以设帽：单条 ≤5MB，但条数无上限。
 * 超出总容量时按 updatedAt 从旧到新淘汰。
 */
async function evictRemoteImageCacheOverflow(maxBytes: number) {
  const [aggregate] = await prisma.$queryRaw<Array<{ total: number | bigint }>>`
    SELECT COALESCE(SUM(LENGTH(content)), 0) AS total FROM "RemoteImageCache"
  `
  let overflow = Number(aggregate?.total ?? 0) - maxBytes
  if (overflow <= 0) return 0

  const rows = await prisma.$queryRaw<Array<{ urlHash: string, bytes: number | bigint }>>`
    SELECT urlHash, LENGTH(content) AS bytes FROM "RemoteImageCache"
    WHERE content IS NOT NULL ORDER BY updatedAt ASC
  `
  const hashes: string[] = []
  for (const row of rows) {
    if (overflow <= 0) break
    hashes.push(row.urlHash)
    overflow -= Number(row.bytes)
  }
  if (!hashes.length) return 0
  // SQLite 绑定参数有上限（旧版 999），必须分批删除。
  let removedCount = 0
  for (let index = 0; index < hashes.length; index += 500) {
    const removed = await prisma.remoteImageCache.deleteMany({
      where: { urlHash: { in: hashes.slice(index, index + 500) } },
    })
    removedCount += removed.count
  }
  return removedCount
}

function readRetentionBytes(name: string, fallback: number) {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value >= 1024 * 1024 ? Math.floor(value) : fallback
}

function daysBefore(now: Date, days: number) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}

function readRetentionDays(name: string, fallback: number) {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value >= 1 && value <= 3650 ? value : fallback
}
