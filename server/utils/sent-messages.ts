import type { MailAttachment, RetryJob, SentMessageAttempt } from '@prisma/client'
import { prisma } from './prisma.js'

const SENT_ATTACHMENT_DOWNLOAD_LIMIT = 100 * 1024 * 1024

type AttachmentMetadata = {
  id?: string
  filename: string
  contentType: string
  size: number | null
  downloadable?: boolean
  downloadUnavailableReason?: string | null
  scanStatus?: string | null
  scanVerdict?: string | null
  scanDetail?: string | null
  pdfPageCount?: number | null
  previewStatus?: string | null
  previewError?: string | null
}

export type SentMessageFilters = {
  accountId?: string | null
  status?: string | null
  hasAttachment?: boolean | null
  hasPdf?: boolean | null
  q?: string | null
  take: number
}

export type SentMessageAttemptInput = {
  sentMessageId: string
  accountId: string
  mode: string
  status: string
  error?: string | null
  smtpResponse?: string | null
  startedAt: Date
  finishedAt?: Date | null
  retryJobId?: string | null
}

export const sentMessageInclude = {
  attachments: { select: {
    id: true, filename: true, contentType: true, size: true, contentHash: true, contentPath: true,
    scanStatus: true, scanVerdict: true, scanDetail: true, pdfPageCount: true, previewStatus: true, previewError: true,
  } },
  _count: { select: { attempts: { where: { mode: { in: ['retry-send', 'retry-append'] as string[] } } } } },
  account: {
    select: {
      id: true,
      email: true,
      provider: true,
      displayName: true,
    },
  },
  attempts: {
    orderBy: { startedAt: 'desc' },
    take: 5,
  },
} as const

type SentMessageWithRelations = {
  id: string
  status: string
  pendingRecipientsJson?: string | null
  sentAt: Date
  attachments: Pick<MailAttachment, keyof typeof sentMessageInclude.attachments.select>[]
  _count: { attempts: number }
  attempts: SentMessageAttempt[]
}

export function normalizeSentMessageFilters(query: Record<string, unknown>): SentMessageFilters {
  return {
    accountId: normalizeOptionalString(query.accountId),
    status: normalizeSentStatus(query.status),
    hasAttachment: normalizeOptionalBoolean(query.hasAttachment),
    hasPdf: normalizeOptionalBoolean(query.hasPdf),
    q: normalizeOptionalString(query.q),
    take: normalizeTake(query.take),
  }
}

export function buildSentMessageWhere(filters: SentMessageFilters, authorizedAccountIds: string[] | null) {
  const where: Record<string, unknown> = {}
  const andConditions: Record<string, unknown>[] = []
  if (filters.accountId) {
    where.accountId = filters.accountId
  } else if (authorizedAccountIds) {
    where.accountId = { in: authorizedAccountIds }
  }
  if (filters.status && filters.status !== 'all') {
    where.status = filters.status
  }
  if (filters.hasAttachment === true) {
    andConditions.push({ attachments: { some: {} } })
  } else if (filters.hasAttachment === false) {
    andConditions.push({ attachments: { none: {} } })
  }
  if (filters.hasPdf === true) {
    andConditions.push({ attachments: { some: pdfAttachmentWhere() } })
  } else if (filters.hasPdf === false) {
    andConditions.push({ NOT: { attachments: { some: pdfAttachmentWhere() } } })
  }
  if (filters.q) {
    where.OR = [
      { to: { contains: filters.q } },
      { cc: { contains: filters.q } },
      { bcc: { contains: filters.q } },
      { subject: { contains: filters.q } },
      { error: { contains: filters.q } },
    ]
  }
  if (andConditions.length) {
    where.AND = andConditions
  }
  return where
}

export async function serializeSentMessages<T extends SentMessageWithRelations>(messages: T[]) {
  const retryJobs = await getRetryJobsForSentMessages(messages.map((message) => message.id))
  return await Promise.all(messages.map((message) => serializeSentMessage(message, retryJobs.get(message.id) ?? null)))
}

export async function serializeSentMessage<T extends SentMessageWithRelations>(message: T, retryJob?: RetryJob | null) {
  const job = typeof retryJob === 'undefined'
    ? await getRetryJobForSentMessage(message.id)
    : retryJob
  const attachmentMetadata = sentAttachmentRecordsToMetadata(message.attachments)
  const { _count, pendingRecipientsJson, ...fields } = message
  const retryCount = _count.attempts
  return {
    ...fields,
    pendingRecipients: pendingRecipientsJson ? JSON.parse(pendingRecipientsJson) as string[] : [],
    attachments: attachmentMetadata,
    attachmentCount: attachmentMetadata.length,
    pdfCount: attachmentMetadata.filter((attachment: AttachmentMetadata) => isPdfAttachment(attachment.filename, attachment.contentType)).length,
    retryCount,
    nextRetryAt: job?.status === 'pending' || job?.status === 'running' ? job.nextRunAt : null,
    lastRetryAt: message.attempts.find((attempt) => attempt.mode.startsWith('retry-'))?.finishedAt ?? null,
    retryJob: job ? serializeRetryJob(job) : null,
    attempts: message.attempts.map(serializeAttempt),
  }
}

export async function createSentMessageAttempt(input: SentMessageAttemptInput) {
  return await prisma.sentMessageAttempt.create({
    data: {
      sentMessageId: input.sentMessageId,
      accountId: input.accountId,
      mode: input.mode,
      status: input.status,
      error: truncate(input.error),
      smtpResponse: truncate(input.smtpResponse),
      startedAt: input.startedAt,
      finishedAt: input.finishedAt ?? new Date(),
      retryJobId: input.retryJobId ?? null,
    },
  })
}

async function getRetryJobsForSentMessages(ids: string[]) {
  if (!ids.length) return new Map<string, RetryJob>()
  const jobs = await prisma.retryJob.findMany({
    where: {
      targetType: 'sentMessage',
      targetId: { in: ids },
      type: { in: ['mail.send', 'mail.appendSent'] },
    },
    orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
  })
  const map = new Map<string, RetryJob>()
  for (const job of jobs) {
    if (job.targetId && !map.has(job.targetId)) {
      map.set(job.targetId, job)
    }
  }
  return map
}

async function getRetryJobForSentMessage(id: string) {
  return await prisma.retryJob.findFirst({
    where: {
      targetType: 'sentMessage',
      targetId: id,
      type: { in: ['mail.send', 'mail.appendSent'] },
    },
    orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
  })
}

function serializeRetryJob(job: RetryJob) {
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    attemptCount: job.attemptCount,
    maxAttempts: job.maxAttempts,
    nextRunAt: job.nextRunAt,
    lastError: job.lastError,
  }
}

function serializeAttempt(attempt: SentMessageAttempt) {
  return {
    id: attempt.id,
    mode: attempt.mode,
    status: attempt.status,
    error: attempt.error,
    smtpResponse: attempt.smtpResponse,
    recipients: attempt.recipientResultJson ? JSON.parse(attempt.recipientResultJson) : null,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    retryJobId: attempt.retryJobId,
  }
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function normalizeSentStatus(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return 'all'
  const normalized = value.trim()
  return ['all', 'sent', 'sent-local', 'partial', 'error', 'scheduled', 'failed', 'sending', 'appending', 'unknown'].includes(normalized) ? normalized : 'all'
}

function normalizeOptionalBoolean(value: unknown) {
  if (value === true || value === 'true') return true
  if (value === false || value === 'false') return false
  return null
}

function normalizeTake(value: unknown) {
  const parsed = Number(value ?? 20)
  if (!Number.isFinite(parsed)) return 20
  return Math.min(Math.max(Math.trunc(parsed), 1), 100)
}

function pdfAttachmentWhere() {
  return {
    OR: [
      { contentType: 'application/pdf' },
      { filename: { endsWith: '.pdf' } },
      { filename: { endsWith: '.PDF' } },
    ],
  }
}

function isPdfAttachment(filename: string, contentType: string) {
  return contentType.toLowerCase() === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')
}

function sentAttachmentRecordsToMetadata(records: SentMessageWithRelations['attachments']): AttachmentMetadata[] {
  return records.map((record) => ({
    id: record.id,
    filename: record.filename,
    contentType: record.contentType,
    size: record.size,
    downloadable: Boolean(record.contentHash || record.contentPath) && record.size <= SENT_ATTACHMENT_DOWNLOAD_LIMIT && record.scanStatus === 'clean',
    downloadUnavailableReason: getSentAttachmentUnavailableReason(Boolean(record.contentHash || record.contentPath), record.size, record.scanStatus),
    scanStatus: record.scanStatus,
    scanVerdict: record.scanVerdict,
    scanDetail: record.scanDetail,
    pdfPageCount: record.pdfPageCount,
    previewStatus: record.previewStatus,
    previewError: record.previewError,
  }))
}

function getSentAttachmentUnavailableReason(hasContent: boolean, size: number | null, scanStatus?: string | null) {
  if (!hasContent) return '内容不可用'
  if (scanStatus === 'infected') return '安全扫描发现风险'
  if (typeof size === 'number' && size > SENT_ATTACHMENT_DOWNLOAD_LIMIT) return '超过系统下载上限'
  return null
}

function truncate(value?: string | null) {
  if (!value) return null
  return value.length > 2000 ? `${value.slice(0, 1997)}...` : value
}
