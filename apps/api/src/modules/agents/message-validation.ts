import {
  normalizeAddressList,
  normalizeHeaderString,
  normalizeOptionalMessageString,
  normalizeRequiredString,
} from '../compose/fields.js'
import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { normalizeAttachmentIds } from '../../../../../server/utils/attachments.js'
import { normalizeMessageIdHeaderLocal, normalizeMessageReferencesLocal } from '../compose/headers.js'
import { normalizeOutgoingAttachmentsLocal } from '../attachments/validation.js'

export function normalizeAgentMessageInput(input: Record<string, unknown>) {
  return {
    ...input,
    accountId: typeof input.accountId === 'undefined' || input.accountId === null || input.accountId === ''
      ? null
      : normalizeRequiredString(input.accountId, 'accountId', 80),
  }
}

export function normalizeAgentExecutableSendPayload(input: unknown) {
  const body = asRecord(input)
  const accountId = normalizeRequiredString(body.accountId, 'accountId', 80)
  const to = normalizeAddressList(body.to, 'to', true)
  const cc = normalizeAddressList(body.cc, 'cc', false)
  const bcc = normalizeAddressList(body.bcc, 'bcc', false)
  const subject = normalizeHeaderString(body.subject, 'subject', 255)
  const bodyText = normalizeOptionalMessageString(body.bodyText, 'bodyText', 100_000)
  const bodyHtml = normalizeOptionalMessageString(body.bodyHtml, 'bodyHtml', 250_000)
  const attachments = normalizeOutgoingAttachmentsLocal(body.attachments)

  if (!subject) throw createHttpError(400, '邮件主题不能为空', 'MESSAGE_SUBJECT_REQUIRED')
  if (!bodyText && !bodyHtml && !attachments.length && !normalizeAttachmentIds(body.draftAttachmentIds ?? []).length) {
    throw createHttpError(400, '邮件正文或附件不能为空', 'MESSAGE_BODY_REQUIRED')
  }

  return {
    accountId,
    to,
    ...(cc ? { cc } : {}),
    ...(bcc ? { bcc } : {}),
    subject,
    ...(bodyText ? { bodyText } : {}),
    ...(bodyHtml ? { bodyHtml } : {}),
    ...(typeof body.fromName !== 'undefined' ? { fromName: normalizeHeaderString(body.fromName, 'fromName', 120) ?? undefined } : {}),
    attachments,
    ...(typeof body.inReplyTo !== 'undefined' ? { inReplyTo: normalizeMessageIdHeaderLocal(body.inReplyTo, 'inReplyTo') } : {}),
    ...(typeof body.references !== 'undefined' ? { references: normalizeMessageReferencesLocal(body.references) } : {}),
  }
}

export function normalizeAgentEmailUpdatePayload(input: unknown) {
  const body = asRecord(input)
  const payload: {
    isRead?: boolean
    isNew?: boolean
    isFlagged?: boolean
    isDeleted?: boolean
    folder?: string
    labels?: string[]
  } = {}
  if (typeof body.isRead !== 'undefined') payload.isRead = normalizeStrictBoolean(body.isRead, 'isRead')
  if (typeof body.isNew !== 'undefined') payload.isNew = normalizeStrictBoolean(body.isNew, 'isNew')
  if (typeof body.isFlagged !== 'undefined') payload.isFlagged = normalizeStrictBoolean(body.isFlagged, 'isFlagged')
  if (typeof body.isDeleted !== 'undefined') payload.isDeleted = normalizeStrictBoolean(body.isDeleted, 'isDeleted')
  if (typeof body.folder !== 'undefined') payload.folder = normalizeAgentMailboxFolder(body.folder)
  if (typeof body.labels !== 'undefined') payload.labels = normalizeAgentLabels(body.labels)
  return payload
}

function normalizeStrictBoolean(value: unknown, field: string) {
  if (typeof value !== 'boolean') {
    throw createHttpError(400, `${field} 必须是布尔值`, 'BOOLEAN_INVALID', { field })
  }
  return value
}

function normalizeAgentMailboxFolder(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createHttpError(400, '邮件文件夹不能为空', 'EMAIL_FOLDER_REQUIRED')
  }
  const folder = value.trim()
  if (folder.length > 255 || /[\u0000-\u001f]/.test(folder)) {
    throw createHttpError(400, '邮件文件夹格式不正确', 'EMAIL_FOLDER_INVALID')
  }
  return folder
}

function normalizeAgentLabels(value: unknown) {
  if (!Array.isArray(value)) {
    throw createHttpError(400, '标签必须是数组', 'LABELS_INVALID')
  }
  if (value.length > 20) {
    throw createHttpError(400, '标签数量不能超过 20 个', 'LABELS_INVALID', { max: 20 })
  }
  return value.map((label) => {
    if (typeof label !== 'string' || !label.trim()) {
      throw createHttpError(400, '标签不能为空', 'LABEL_INVALID')
    }
    const normalized = label.trim()
    if (normalized.length > 80 || /[\u0000-\u001f]/.test(normalized)) {
      throw createHttpError(400, '标签格式不正确', 'LABEL_INVALID')
    }
    return normalized
  })
}
