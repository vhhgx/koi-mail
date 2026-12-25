import { auditFailure, auditSuccess, errorSummary } from './audit'
import { prisma } from './prisma.js'
import { RETRY_LOCK_STALE_MS, markRetryJobFailure, markRetryJobRunning, markRetryJobSuccess, parseRetryPayload } from './retry-queue'
import { retrySentMessage, syncAccount, syncRemoteEmailState } from './real-mail'

type RetryRunnerActor = {
  actorType?: 'user' | 'agent' | 'system'
  actorId?: string | null
  actorEmail?: string | null
}

export async function runRetryJob(id: string, actor: RetryRunnerActor = {}) {
  const job = await markRetryJobRunning(id)
  if (!job) {
    return { job: null, result: null, skipped: true as const }
  }

  try {
    const payload = parseRetryPayload(job.payloadJson)
    const result = await executeRetryJob(job.type, job.targetId, job.accountId, payload)
    const updated = await markRetryJobSuccess(id)
    await auditSuccess(null, {
      actorType: actor.actorType ?? 'system',
      actorId: actor.actorId ?? null,
      actorEmail: actor.actorEmail ?? null,
      action: 'retryJob.run.success',
      targetType: 'retryJob',
      targetId: id,
      accountId: job.accountId,
      metadata: { type: job.type, result },
    })
    return { job: updated, result }
  } catch (error) {
    const updated = await markRetryJobFailure(id, error)
    await auditFailure(null, {
      actorType: actor.actorType ?? 'system',
      actorId: actor.actorId ?? null,
      actorEmail: actor.actorEmail ?? null,
      action: 'retryJob.run.failure',
      targetType: 'retryJob',
      targetId: id,
      accountId: job.accountId,
      errorSummary: errorSummary(error),
      metadata: { type: job.type },
    })
    throw Object.assign(error instanceof Error ? error : new Error('Retry job failed'), { retryJob: updated })
  }
}

async function executeRetryJob(
  type: string,
  targetId: string | null,
  accountId: string | null,
  payload: Record<string, unknown>,
) {
  if (type === 'mail.send' || type === 'mail.appendSent') {
    if (!targetId) throw new Error('Retry job is missing sent message id')
    const result = await retrySentMessage(targetId, { jobType: type })
    if (!result.ok) throw new Error(('warning' in result && result.warning) || result.remoteAppend.error || '保存发送副本失败')
    return result
  }

  if (type === 'mail.remoteState') {
    if (!targetId) throw new Error('Retry job is missing email id')
    const result = await syncRemoteEmailState(targetId, normalizeRemoteStatePayload(payload), { enqueueOnFailure: false })
    if (!result.ok) throw new Error('error' in result && result.error ? result.error : 'Remote state retry failed')
    return result
  }

  if (type === 'mail.sync') {
    if (!accountId) throw new Error('Retry job is missing account id')
    const result = await syncAccount(accountId, 'retry', {
      folder: typeof payload.folder === 'string' ? payload.folder : undefined,
      enqueueOnFailure: false,
    })
    if (!result.ok) throw new Error('error' in result && result.error ? result.error : 'Sync retry failed')
    return result
  }

  throw new Error(`Unsupported retry job type: ${type}`)
}

function normalizeRemoteStatePayload(payload: Record<string, unknown>) {
  return {
    ...(typeof payload.isRead === 'boolean' ? { isRead: payload.isRead } : {}),
    ...(typeof payload.isFlagged === 'boolean' ? { isFlagged: payload.isFlagged } : {}),
    ...(typeof payload.isDeleted === 'boolean' ? { isDeleted: payload.isDeleted } : {}),
    ...(typeof payload.folder === 'string' ? { folder: payload.folder } : {}),
    ...(typeof payload.sourceFolder === 'string' ? { sourceFolder: payload.sourceFolder } : {}),
  }
}

export async function runDueRetryJobs(limit = 10) {
  const now = new Date()
  const jobs = await prisma.retryJob.findMany({
    where: {
      nextRunAt: { lte: now },
      OR: [
        { status: 'pending' },
        // 进程崩溃会留下 running 残锁，必须能被定时恢复，否则任务永久卡死。
        { status: 'running', lockedAt: { lt: new Date(now.getTime() - RETRY_LOCK_STALE_MS) } },
        { status: 'running', lockedAt: null },
      ],
    },
    orderBy: [{ nextRunAt: 'asc' }, { createdAt: 'asc' }],
    take: Math.min(Math.max(limit, 1), 50),
  })

  const results = []
  for (const job of jobs) {
    try {
      const outcome = await runRetryJob(job.id)
      if (outcome.skipped) {
        results.push({ id: job.id, ok: true, skipped: true })
        continue
      }
      results.push({ id: job.id, ok: true, job: outcome.job, result: outcome.result })
    } catch (error) {
      results.push({ id: job.id, ok: false, error: errorSummary(error) })
    }
  }
  return results
}
