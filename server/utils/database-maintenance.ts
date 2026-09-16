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

  return {
    sessions: sessions.count,
    loginAttempts: loginAttempts.count,
    syncLogs: syncLogs.count,
    agentOperations: agentOperations.count,
    remoteImages: remoteImages.count,
    auditLogs: auditLogs.count,
    idempotencyRecords: idempotencyRecords.count,
    syncLeases: syncLeases.count,
    attachmentFiles: attachmentFiles.removedFiles,
    attachmentBytes: attachmentFiles.removedBytes,
  }
}

function daysBefore(now: Date, days: number) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}

function readRetentionDays(name: string, fallback: number) {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value >= 1 && value <= 3650 ? value : fallback
}
