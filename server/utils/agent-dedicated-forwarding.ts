import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { sanitizeEmailHtml } from './html-sanitizer.js'
import { prisma } from './prisma.js'
import { createApiError } from './route-errors.js'

const TARGET_FOLDER = 'INBOX'
const SIMPLE_EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/

type PrismaClientOrTx = typeof prisma | Prisma.TransactionClient

type ForwardedMessageInput = {
  targetAccountId?: unknown
  externalId?: unknown
  sourceProvider?: unknown
  sourceMailbox?: unknown
  originalRecipient?: unknown
  messageId?: unknown
  inReplyTo?: unknown
  references?: unknown
  fromName?: unknown
  fromAddress?: unknown
  to?: unknown
  cc?: unknown
  subject?: unknown
  date?: unknown
  bodyText?: unknown
  bodyHtml?: unknown
  labels?: unknown
}

type NormalizedForwardedMessage = {
  targetAccountId: string
  externalId: string | null
  sourceProvider: string | null
  sourceMailbox: string | null
  originalRecipient: string | null
  messageId: string
  inReplyTo: string | null
  references: string[]
  fromName: string | null
  fromAddress: string
  to: string
  cc: string | null
  subject: string
  date: Date
  bodyText: string | null
  bodyHtml: string | null
  labels: string[]
}

export function normalizeForwardedMessagePayload(input: ForwardedMessageInput): NormalizedForwardedMessage {
  const bodyText = normalizeOptionalString(input.bodyText, 'bodyText', 200_000)
  const bodyHtml = normalizeOptionalHtml(input.bodyHtml)
  if (!bodyText && !bodyHtml) {
    throw createApiError(400, 'FORWARDED_MESSAGE_BODY_REQUIRED', '转发邮件正文不能为空')
  }

  const externalId = normalizeOptionalToken(input.externalId, 'externalId', 160)
  const messageId = normalizeOptionalMessageId(input.messageId)
    ?? `<lumina-forward-${externalId ?? randomUUID()}@lumina.local>`

  return {
    targetAccountId: normalizeRequiredId(input.targetAccountId, 'targetAccountId'),
    externalId,
    sourceProvider: normalizeOptionalString(input.sourceProvider, 'sourceProvider', 80),
    sourceMailbox: normalizeOptionalAddress(input.sourceMailbox, 'sourceMailbox'),
    originalRecipient: normalizeOptionalAddress(input.originalRecipient, 'originalRecipient'),
    messageId,
    inReplyTo: normalizeOptionalMessageId(input.inReplyTo),
    references: normalizeReferences(input.references),
    fromName: normalizeHeaderString(input.fromName, 'fromName', 120),
    fromAddress: normalizeRequiredAddress(input.fromAddress, 'fromAddress'),
    to: normalizeAddressList(input.to, 'to', { fallback: normalizeOptionalAddress(input.originalRecipient, 'originalRecipient') }) ?? normalizeRequiredAddress(input.to, 'to'),
    cc: normalizeAddressList(input.cc, 'cc', { required: false }),
    subject: normalizeHeaderString(input.subject, 'subject', 255) ?? '(无主题)',
    date: normalizeDate(input.date),
    bodyText,
    bodyHtml,
    labels: normalizeLabels(input.labels),
  }
}

export async function ingestForwardedMessageToDedicatedMailbox(input: NormalizedForwardedMessage, db: PrismaClientOrTx = prisma) {
  const target = await db.account.findUnique({
    where: { id: input.targetAccountId },
    select: { id: true, email: true, isAgentDedicated: true, defaultAgentAppId: true },
  })

  if (!target) {
    throw createApiError(404, 'AGENT_DEDICATED_ACCOUNT_NOT_FOUND', '目标专属 Agent 邮箱不存在')
  }
  if (!target.isAgentDedicated) {
    throw createApiError(400, 'AGENT_DEDICATED_ACCOUNT_REQUIRED', '目标邮箱不是 Agent 专属邮箱')
  }

  const existing = await findExistingForwardedMessage(db, input)
  if (existing) {
    return {
      created: false,
      skipped: true,
      emailId: existing.id,
      targetAccount: target,
    }
  }

  const maxUid = await db.email.aggregate({
    where: { accountId: target.id, folder: TARGET_FOLDER },
    _max: { uid: true },
  })
  const labels = buildForwardedLabels(input)
  const bodyText = input.bodyText ?? textFromHtml(input.bodyHtml ?? '')

  const email = await db.email.create({
    data: {
      accountId: target.id,
      messageId: input.messageId,
      inReplyTo: input.inReplyTo,
      referencesJson: JSON.stringify(input.references),
      uid: (maxUid._max.uid ?? 0) + 1,
      folder: TARGET_FOLDER,
      subject: input.subject,
      fromName: input.fromName,
      fromAddress: input.fromAddress,
      to: input.to,
      cc: input.cc,
      date: input.date,
      isRead: false,
      isNew: true,
      isFlagged: false,
      isDeleted: false,
      labelsJson: JSON.stringify(labels),
      hasAttachment: false,
      attachmentsJson: '[]',
      remoteImagesJson: '[]',
      cidImagesJson: '[]',
      snippet: makeSnippet(bodyText),
      bodyText,
      bodyHtml: input.bodyHtml,
      agentTicketStatus: 'open',
    },
  })

  return {
    created: true,
    skipped: false,
    emailId: email.id,
    targetAccount: target,
  }
}

async function findExistingForwardedMessage(db: PrismaClientOrTx, input: NormalizedForwardedMessage) {
  const duplicateFilters = [
    input.externalId ? { labelsJson: { contains: `external-forward:${input.externalId}` } } : null,
    { messageId: input.messageId },
  ].filter(Boolean)

  return await db.email.findFirst({
    where: {
      accountId: input.targetAccountId,
      folder: TARGET_FOLDER,
      OR: duplicateFilters as Prisma.EmailWhereInput[],
    },
    select: { id: true },
  })
}

function buildForwardedLabels(input: NormalizedForwardedMessage) {
  return [...new Set([
    'Agent Forwarded',
    'external-forward',
    ...(input.externalId ? [`external-forward:${input.externalId}`] : []),
    ...(input.sourceProvider ? [`forwarded-provider:${input.sourceProvider}`] : []),
    ...(input.sourceMailbox ? [`forwarded-from:${input.sourceMailbox}`] : []),
    ...(input.originalRecipient ? [`forwarded-recipient:${input.originalRecipient}`] : []),
    ...input.labels,
  ])]
}

function normalizeRequiredId(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 80 || /[\u0000-\u001f]/.test(value)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 格式不正确`, { field })
  }
  return value.trim()
}

function normalizeOptionalToken(value: unknown, field: string, maxLength: number) {
  if (value == null || value === '') return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }
  const normalized = value.trim()
  if (!normalized) return null
  if (normalized.length > maxLength || /[\u0000-\u001f]/.test(normalized)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 格式不正确`, { field })
  }
  return normalized
}

function normalizeOptionalString(value: unknown, field: string, maxLength: number) {
  if (value == null || value === '') return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }
  const normalized = value.trim()
  if (!normalized) return null
  if (normalized.length > maxLength || /[\u0000-\u001f]/.test(normalized)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 格式不正确`, { field })
  }
  return normalized
}

function normalizeHeaderString(value: unknown, field: string, maxLength: number) {
  return normalizeOptionalString(value, field, maxLength)?.replace(/[\r\n]+/g, ' ') ?? null
}

function normalizeOptionalHtml(value: unknown) {
  const html = normalizeOptionalString(value, 'bodyHtml', 500_000)
  return html ? sanitizeEmailHtml(html) : null
}

function normalizeRequiredAddress(value: unknown, field: string) {
  const normalized = normalizeOptionalAddress(value, field)
  if (!normalized) {
    throw createApiError(400, 'EMAIL_ADDRESS_REQUIRED', `${field} 不能为空`, { field })
  }
  return normalized
}

function normalizeOptionalAddress(value: unknown, field: string) {
  if (value == null || value === '') return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'EMAIL_ADDRESS_INVALID', `${field} 必须是邮箱地址`, { field })
  }
  const normalized = value.trim()
  if (!normalized) return null
  if (!SIMPLE_EMAIL_PATTERN.test(normalized) || normalized.length > 255) {
    throw createApiError(400, 'EMAIL_ADDRESS_INVALID', `${field} 格式不正确`, { field })
  }
  return normalized
}

function normalizeAddressList(value: unknown, field: string, options: { required?: boolean, fallback?: string | null } = {}) {
  if ((value == null || value === '') && options.fallback) return options.fallback
  if (value == null || value === '') {
    if (options.required === false) return null
    throw createApiError(400, 'EMAIL_ADDRESS_REQUIRED', `${field} 不能为空`, { field })
  }

  const raw = Array.isArray(value) ? value : String(value).split(',')
  const addresses = raw.map((item) => normalizeRequiredAddress(item, field))
  if (addresses.length > 50) {
    throw createApiError(400, 'EMAIL_ADDRESS_TOO_MANY', `${field} 不能超过 50 个地址`, { field, max: 50 })
  }
  return [...new Set(addresses)].join(', ')
}

function normalizeOptionalMessageId(value: unknown) {
  if (value == null || value === '') return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'MESSAGE_ID_INVALID', 'messageId 格式不正确')
  }
  const normalized = value.trim()
  if (!normalized) return null
  if (normalized.length > 255 || /[\r\n\u0000-\u001f]/.test(normalized)) {
    throw createApiError(400, 'MESSAGE_ID_INVALID', 'messageId 格式不正确')
  }
  return normalized.startsWith('<') && normalized.endsWith('>') ? normalized : `<${normalized}>`
}

function normalizeReferences(value: unknown) {
  if (value == null || value === '') return []
  const raw = Array.isArray(value) ? value : String(value).split(/\s+/)
  if (raw.length > 50) {
    throw createApiError(400, 'REFERENCES_TOO_MANY', 'references 数量不能超过 50 个', { max: 50 })
  }
  return raw.map((item) => normalizeOptionalMessageId(item)).filter(Boolean) as string[]
}

function normalizeDate(value: unknown) {
  if (value == null || value === '') return new Date()
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) {
    throw createApiError(400, 'DATE_INVALID', 'date 格式不正确')
  }
  return date
}

function normalizeLabels(value: unknown) {
  if (value == null || value === '') return []
  if (!Array.isArray(value)) {
    throw createApiError(400, 'LABELS_INVALID', 'labels 必须是数组')
  }
  if (value.length > 20) {
    throw createApiError(400, 'LABELS_TOO_MANY', 'labels 不能超过 20 个', { max: 20 })
  }
  return value.map((label) => {
    if (typeof label !== 'string' || !label.trim()) {
      throw createApiError(400, 'LABEL_INVALID', '标签不能为空')
    }
    const normalized = label.trim()
    if (normalized.length > 80 || /[\u0000-\u001f]/.test(normalized)) {
      throw createApiError(400, 'LABEL_INVALID', '标签格式不正确')
    }
    return normalized
  })
}

function makeSnippet(value: string | null) {
  if (!value) return null
  return value.replace(/\s+/g, ' ').trim().slice(0, 180) || null
}

function textFromHtml(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}
