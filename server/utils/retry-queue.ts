import { prisma } from './prisma.js'

type RetryJobInput = {
  type: string
  dedupeKey?: string | null
  accountId?: string | null
  targetType?: string | null
  targetId?: string | null
  payload?: Record<string, unknown>
  summary?: Record<string, unknown>
  maxAttempts?: number
  nextRunAt?: Date
  lastError?: string | null
}

export async function enqueueRetryJob(input: RetryJobInput) {
  const data = {
    type: input.type,
    accountId: input.accountId ?? null,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    payloadJson: stringify(input.payload),
    summaryJson: stringify(input.summary),
    maxAttempts: input.maxAttempts ?? 5,
    nextRunAt: input.nextRunAt ?? new Date(),
    lastError: truncate(input.lastError),
  }

  if (!input.dedupeKey) {
    return await prisma.retryJob.create({ data })
  }

  return await prisma.retryJob.upsert({
    where: { dedupeKey: input.dedupeKey },
    create: {
      ...data,
      dedupeKey: input.dedupeKey,
    },
    update: {
      ...data,
      status: 'pending',
      lockedAt: null,
      startedAt: null,
      finishedAt: null,
    },
  })
}

export async function markRetryJobRunning(id: string) {
  return await prisma.retryJob.update({
    where: { id },
    data: {
      status: 'running',
      lockedAt: new Date(),
      startedAt: new Date(),
      attemptCount: { increment: 1 },
    },
  })
}

export async function markRetryJobSuccess(id: string) {
  return await prisma.retryJob.update({
    where: { id },
    data: {
      status: 'success',
      lockedAt: null,
      finishedAt: new Date(),
      lastError: null,
    },
  })
}

export async function markRetryJobFailure(id: string, error: unknown) {
  const job = await prisma.retryJob.findUniqueOrThrow({ where: { id } })
  const attempts = job.attemptCount
  const failedPermanently = attempts >= job.maxAttempts
  return await prisma.retryJob.update({
    where: { id },
    data: {
      status: failedPermanently ? 'failed' : 'pending',
      lockedAt: null,
      finishedAt: failedPermanently ? new Date() : null,
      lastError: truncate(getErrorMessage(error)),
      nextRunAt: nextBackoff(attempts),
    },
  })
}

export async function listRetryJobs(options: {
  status?: string | null
  type?: string | null
  accountId?: string | null
  limit?: number
} = {}) {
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
    payload: parseJson(job.payloadJson),
    summary: parseJson(job.summaryJson),
  }))
}

export function parseRetryPayload(value: string) {
  return parseJson(value)
}

function nextBackoff(attemptCount: number) {
  const minutes = Math.min(60, Math.max(1, 2 ** Math.max(0, attemptCount - 1)))
  return new Date(Date.now() + minutes * 60 * 1000)
}

function stringify(value: Record<string, unknown> | undefined) {
  if (!value) return '{}'
  try {
    return JSON.stringify(value)
  } catch {
    return '{}'
  }
}

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'statusMessage' in error && typeof error.statusMessage === 'string') {
    return error.statusMessage
  }
  if (error instanceof Error) return error.message
  return 'Retry job failed'
}

function truncate(value: string | null | undefined, max = 1000) {
  if (!value) return null
  return value.length > max ? value.slice(0, max) : value
}
