import { normalizeOutgoingAttachments, type OutgoingAttachment } from './attachments'
import { sanitizeEmailHtml } from './html-sanitizer'
import { createApiError } from './route-errors'

const SIMPLE_EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/

type MessageDraftInput = {
  accountId?: unknown
  to?: unknown
  cc?: unknown
  bcc?: unknown
  subject?: unknown
  bodyText?: unknown
  bodyHtml?: unknown
  fromName?: unknown
  attachments?: unknown
  inReplyTo?: unknown
  references?: unknown
}

type NormalizedMessageDraft = {
  accountId: string
  to: string | null
  cc: string | null
  bcc: string | null
  subject: string | null
  bodyText: string | null
  bodyHtml: string | null
  attachments: OutgoingAttachment[]
}

type NormalizedSendMessage = {
  accountId: string
  to: string
  cc?: string
  bcc?: string
  subject: string
  bodyText?: string
  bodyHtml?: string
  fromName?: string
  attachments: OutgoingAttachment[]
  inReplyTo?: string
  references?: string[]
}

type NormalizedAgentMessageDraft = Omit<NormalizedMessageDraft, 'accountId'> & {
  accountId: string | null
}

type NormalizedAgentSendMessage = Omit<NormalizedSendMessage, 'accountId'> & {
  accountId: string | null
}

export function normalizeDraftPayload(input: MessageDraftInput): NormalizedMessageDraft {
  const accountId = normalizeRequiredString(input.accountId, 'accountId')
  return {
    ...normalizeDraftFields(input),
    accountId,
  }
}

export function normalizeAgentDraftPayload(input: MessageDraftInput): NormalizedAgentMessageDraft {
  const accountId = typeof input.accountId === 'undefined' || input.accountId === null || input.accountId === ''
    ? null
    : normalizeRequiredString(input.accountId, 'accountId')

  return {
    ...normalizeDraftFields(input),
    accountId,
  }
}

function normalizeDraftFields(input: MessageDraftInput): Omit<NormalizedMessageDraft, 'accountId'> {
  const to = normalizeAddressList(input.to, 'to', { required: false })
  const cc = normalizeAddressList(input.cc, 'cc', { required: false })
  const bcc = normalizeAddressList(input.bcc, 'bcc', { required: false })

  return {
    to,
    cc,
    bcc,
    subject: normalizeHeaderString(input.subject, 'subject', 255),
    bodyText: normalizeOptionalString(input.bodyText, 'bodyText', 100_000),
    bodyHtml: normalizeOptionalString(input.bodyHtml, 'bodyHtml', 250_000),
    attachments: normalizeOutgoingAttachments(input.attachments),
  }
}

export function normalizeSendPayload(input: MessageDraftInput): NormalizedSendMessage {
  const draft = normalizeDraftPayload(input)
  return normalizeSendFromDraft(input, draft) as NormalizedSendMessage
}

export function normalizeAgentSendPayload(input: MessageDraftInput): NormalizedAgentSendMessage {
  const draft = normalizeAgentDraftPayload(input)
  return normalizeSendFromDraft(input, draft) as NormalizedAgentSendMessage
}

function normalizeSendFromDraft(input: MessageDraftInput, draft: NormalizedMessageDraft | NormalizedAgentMessageDraft) {
  const subject = draft.subject
  const bodyText = draft.bodyText
  const bodyHtml = draft.bodyHtml

  if (!draft.to) {
    throw createApiError(400, 'MESSAGE_RECIPIENT_REQUIRED', '至少需要填写一个收件人')
  }
  if (!subject) {
    throw createApiError(400, 'MESSAGE_SUBJECT_REQUIRED', '邮件主题不能为空')
  }
  if (!bodyText && !bodyHtml && !draft.attachments.length) {
    throw createApiError(400, 'MESSAGE_BODY_REQUIRED', '邮件正文或附件不能为空')
  }

  return {
    accountId: draft.accountId,
    to: draft.to,
    ...(draft.cc ? { cc: draft.cc } : {}),
    ...(draft.bcc ? { bcc: draft.bcc } : {}),
    subject,
    ...(bodyText ? { bodyText } : {}),
    ...(bodyHtml ? { bodyHtml } : {}),
    ...(typeof input.fromName !== 'undefined' ? { fromName: normalizeHeaderString(input.fromName, 'fromName', 120) ?? undefined } : {}),
    attachments: draft.attachments,
    ...(typeof input.inReplyTo !== 'undefined' ? { inReplyTo: normalizeMessageIdHeader(input.inReplyTo, 'inReplyTo') } : {}),
    ...(typeof input.references !== 'undefined' ? { references: normalizeReferences(input.references) } : {}),
  }
}

export function normalizeDraftPatchPayload(input: MessageDraftInput) {
  const data: Partial<NormalizedMessageDraft> = {}

  if (typeof input.accountId !== 'undefined') {
    data.accountId = normalizeRequiredString(input.accountId, 'accountId')
  }
  if (typeof input.to !== 'undefined') {
    data.to = normalizeAddressList(input.to, 'to', { required: false })
  }
  if (typeof input.cc !== 'undefined') {
    data.cc = normalizeAddressList(input.cc, 'cc', { required: false })
  }
  if (typeof input.bcc !== 'undefined') {
    data.bcc = normalizeAddressList(input.bcc, 'bcc', { required: false })
  }
  if (typeof input.subject !== 'undefined') {
    data.subject = normalizeHeaderString(input.subject, 'subject', 255)
  }
  if (typeof input.bodyText !== 'undefined') {
    data.bodyText = normalizeOptionalString(input.bodyText, 'bodyText', 100_000)
  }
  if (typeof input.bodyHtml !== 'undefined') {
    data.bodyHtml = normalizeOptionalString(input.bodyHtml, 'bodyHtml', 250_000)
  }
  if (typeof input.attachments !== 'undefined') {
    data.attachments = normalizeOutgoingAttachments(input.attachments)
  }

  return data
}

function normalizeRequiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createApiError(400, 'FIELD_REQUIRED', `${field} 不能为空`, { field })
  }

  return value.trim()
}

function normalizeOptionalString(value: unknown, field: string, maxLength: number) {
  if (value == null) {
    return null
  }
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }

  const normalized = value.trim()
  if (!normalized) {
    return null
  }
  if (normalized.length > maxLength) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 不能超过 ${maxLength} 个字符`, { field, maxLength })
  }

  return field === 'bodyHtml' ? sanitizeEmailHtml(normalized) : normalized
}

function normalizeHeaderString(value: unknown, field: string, maxLength: number) {
  const normalized = normalizeOptionalString(value, field, maxLength)
  if (normalized && /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 包含非法控制字符`, { field })
  }

  return normalized
}

function normalizeAddressList(value: unknown, field: string, options: { required: boolean }) {
  if (value == null || value === '') {
    if (options.required) {
      throw createApiError(400, 'MESSAGE_RECIPIENT_REQUIRED', `${field} 不能为空`, { field })
    }
    return null
  }
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }

  const parts = value.split(/[;,]/).map((part) => part.trim()).filter(Boolean)
  if (!parts.length) {
    if (options.required) {
      throw createApiError(400, 'MESSAGE_RECIPIENT_REQUIRED', `${field} 不能为空`, { field })
    }
    return null
  }

  const invalid = parts.find((part) => !isValidMailbox(part))
  if (invalid) {
    throw createApiError(400, 'MESSAGE_RECIPIENT_INVALID', `${field} 包含无效邮箱地址：${invalid}`, { field, value: invalid })
  }
  const unsafe = parts.find((part) => /[\u0000-\u001f\u007f]/.test(part))
  if (unsafe) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 包含非法控制字符`, { field })
  }

  return parts.join(', ')
}

function isValidMailbox(value: string) {
  const angleMatch = value.match(/<([^<>]+)>$/)
  const address = angleMatch?.[1] ?? value
  return SIMPLE_EMAIL_PATTERN.test(address.trim())
}

function normalizeMessageIdHeader(value: unknown, field: string) {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }

  const normalized = value.trim()
  if (!normalized) return undefined
  if (normalized.length > 998 || /[\r\n\u0000-\u001f\u007f]/.test(normalized)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 包含非法控制字符`, { field })
  }
  return normalized
}

function normalizeReferences(value: unknown) {
  if (value == null || value === '') return undefined
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\s+/) : null
  if (!items) {
    throw createApiError(400, 'FIELD_INVALID', 'references 必须是数组或字符串', { field: 'references' })
  }

  const normalized = items
    .map((item) => normalizeMessageIdHeader(item, 'references'))
    .filter((item): item is string => Boolean(item))

  return normalized.length ? normalized.slice(-20) : undefined
}
