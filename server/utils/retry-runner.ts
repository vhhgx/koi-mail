import { auditFailure, auditSuccess, errorSummary } from './audit'
import { prisma } from './prisma'
import { markRetryJobFailure, markRetryJobRunning, markRetryJobSuccess, parseRetryPayload } from './retry-queue'
import { retrySentMessage, syncAccount, syncRemoteEmailState } from './real-mail'

type RetryRunnerActor = {
  actorType?: 'user' | 'agent' | 'system'
  actorId?: string | null
  actorEmail?: string | null
}

export async function runRetryJob(id: string, actor: RetryRunnerActor = {}) {
  const job = await markRetryJobRunning(id)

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
    return await retrySentMessage(targetId)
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
  const jobs = await prisma.retryJob.findMany({
    where: {
      status: 'pending',
      nextRunAt: { lte: new Date() },
    },
    orderBy: [{ nextRunAt: 'asc' }, { createdAt: 'asc' }],
    take: Math.min(Math.max(limit, 1), 50),
  })

  const results = []
  for (const job of jobs) {
    try {
      results.push({ id: job.id, ok: true, ...(await runRetryJob(job.id)) })
    } catch (error) {
      results.push({ id: job.id, ok: false, error: errorSummary(error) })
    }
  }
  return results
}
