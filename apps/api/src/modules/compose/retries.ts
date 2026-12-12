import type Router from '@koa/router'
import {
  asOptionalRecord,
  normalizeBodyLimit,
  normalizeQueryLimit,
  normalizeQueryString,
  parseJsonObject,
} from '../../shared/request.js'
import { assertMailboxAccess, getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { runRetryBridge } from '../../bridges/retry.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerComposeRetries(router: Router) {
  router.get('/api/admin/retry-jobs', async (ctx) => {
    const user = await requireUser(ctx)
    const status = normalizeQueryString(ctx.query.status) ?? 'pending'
    const type = normalizeQueryString(ctx.query.type)
    const accountId = normalizeQueryString(ctx.query.accountId)
    const limit = normalizeQueryLimit(ctx.query.limit, 100, 200)
    const allJobs = await listRetryJobsLocal({ status, type, accountId, limit })
    let jobs = allJobs
    {
      const allowedIds = new Set(await getAuthorizedAccountIds(user, 'canRead') ?? [])
      jobs = allJobs.filter((job) => Boolean(job.accountId && allowedIds.has(job.accountId)))
    }

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.retryJob.list',
      targetType: 'retryJob',
      metadata: { status, type, accountId, limit, count: jobs.length },
    })

    ctx.body = { jobs }
  })

  router.post('/api/admin/retry-jobs/:id/run', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Retry job id is required', 'RETRY_JOB_ID_REQUIRED')
    const job = await prisma.retryJob.findUnique({ where: { id }, select: { accountId: true, type: true } })
    if (!job?.accountId) throw createHttpError(404, '重试任务不存在', 'RETRY_JOB_NOT_FOUND')
    await assertMailboxAccess(user, job.accountId, ['mail.send', 'mail.appendSent'].includes(job.type) ? 'canSend' : 'canWrite')
    ctx.body = await runRetryBridge('run-one', { id, actorId: user.id, actorEmail: user.email })
  })

  router.post('/api/admin/retry-jobs/run-due', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const limit = normalizeBodyLimit(body.limit, 10, 50)
    const [write, send] = await Promise.all([getAuthorizedAccountIds(user, 'canWrite'), getAuthorizedAccountIds(user, 'canSend')])
    const sendTypes = ['mail.send', 'mail.appendSent']
    const dueJobs = await prisma.retryJob.findMany({
      where: { status: 'pending', nextRunAt: { lte: new Date() }, OR: [
        { type: { in: sendTypes }, accountId: { in: send } },
        { type: { notIn: sendTypes }, accountId: { in: write } },
      ] },
      orderBy: { nextRunAt: 'asc' }, take: limit, select: { id: true },
    })
    const results = []
    for (const job of dueJobs) {
      results.push(await runRetryBridge('run-one', { id: job.id, actorId: user.id, actorEmail: user.email }))
    }
    const result = { results }
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.retryJob.runDue',
      targetType: 'retryJob',
      metadata: {
        limit,
        successCount: Array.isArray((result as any).results) ? (result as any).results.filter((item: any) => item.ok).length : undefined,
        failureCount: Array.isArray((result as any).results) ? (result as any).results.filter((item: any) => !item.ok).length : undefined,
      },
    })
    ctx.body = result
  })
}

async function listRetryJobsLocal(options: { status?: string | null, type?: string | null, accountId?: string | null, limit?: number }) {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 200)
  const jobs = await prisma.retryJob.findMany({
    where: {
      ...(options.status && options.status !== 'all' ? { status: options.status } : {}),
      ...(options.type ? { type: { contains: options.type } } : {}),
      ...(options.accountId ? { accountId: options.accountId } : {}),
    },
    orderBy: [{ status: 'asc' }, { nextRunAt: 'asc' }, { createdAt: 'desc' }],
    take: limit,
  })
  return jobs.map((job) => ({
    ...job,
    payload: parseJsonObject(job.payloadJson),
    summary: parseJsonObject(job.summaryJson),
  }))
}
