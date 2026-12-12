import {
  normalizeAddressList,
  normalizeHeaderString,
  normalizeOptionalMessageString,
  normalizeRequiredString,
} from './fields.js'
import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { normalizeAttachmentIds } from '../../../../../server/utils/attachments.js'
import { normalizeMessageIdHeaderLocal, normalizeMessageReferencesLocal } from './headers.js'
import { normalizeOutgoingAttachmentsLocal } from '../attachments/validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { sanitizeEmailHtml } from '../../../../../server/utils/html-sanitizer.js'

export async function assertWritableAccount(accountId: string) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      status: true,
    },
  })

  if (!account) {
    throw createHttpError(404, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND')
  }
  if (account.status === 'disabled') {
    throw createHttpError(400, '邮箱账号已停用', 'ACCOUNT_DISABLED')
  }
}

export function normalizeDraftCreatePayload(input: unknown) {
  const body = asRecord(input)
  return {
    ...normalizeDraftFields(body),
    accountId: normalizeRequiredString(body.accountId, 'accountId', 80),
  }
}

export function normalizeDraftPatchPayload(input: unknown) {
  const body = asRecord(input)
  const data: {
    accountId?: string
    to?: string | null
    cc?: string | null
    bcc?: string | null
    subject?: string | null
    bodyText?: string | null
    bodyHtml?: string | null
  } = {}

  if (typeof body.accountId !== 'undefined') data.accountId = normalizeRequiredString(body.accountId, 'accountId', 80)
  if (typeof body.to !== 'undefined') data.to = normalizeAddressList(body.to, 'to', false)
  if (typeof body.cc !== 'undefined') data.cc = normalizeAddressList(body.cc, 'cc', false)
  if (typeof body.bcc !== 'undefined') data.bcc = normalizeAddressList(body.bcc, 'bcc', false)
  if (typeof body.subject !== 'undefined') data.subject = normalizeHeaderString(body.subject, 'subject', 255)
  if (typeof body.bodyText !== 'undefined') data.bodyText = normalizeOptionalMessageString(body.bodyText, 'bodyText', 100_000)
  if (typeof body.bodyHtml !== 'undefined') data.bodyHtml = sanitizeDraftHtml(normalizeOptionalMessageString(body.bodyHtml, 'bodyHtml', 250_000))

  return data
}

function normalizeDraftFields(body: Record<string, unknown>) {
  return {
    to: normalizeAddressList(body.to, 'to', false),
    cc: normalizeAddressList(body.cc, 'cc', false),
    bcc: normalizeAddressList(body.bcc, 'bcc', false),
    subject: normalizeHeaderString(body.subject, 'subject', 255),
    bodyText: normalizeOptionalMessageString(body.bodyText, 'bodyText', 100_000),
    // 草稿可由 Agent API 写入，且前端预览直接渲染 HTML，必须与收件邮件同样消毒。
    bodyHtml: sanitizeDraftHtml(normalizeOptionalMessageString(body.bodyHtml, 'bodyHtml', 250_000)),
  }
}

function sanitizeDraftHtml(value: string | null) {
  return value ? sanitizeEmailHtml(value) || null : null
}

export function normalizeSendPayload(input: unknown) {
  const body = asRecord(input)
  const accountId = normalizeRequiredString(body.accountId, 'accountId', 80)
  const to = normalizeAddressList(body.to, 'to', true)
  const cc = normalizeAddressList(body.cc, 'cc', false)
  const bcc = normalizeAddressList(body.bcc, 'bcc', false)
  const subject = normalizeHeaderString(body.subject, 'subject', 255)
  const bodyText = normalizeOptionalMessageString(body.bodyText, 'bodyText', 100_000)
  const bodyHtml = normalizeOptionalMessageString(body.bodyHtml, 'bodyHtml', 250_000)
  const attachments = normalizeOutgoingAttachmentsLocal(body.attachments)

  if (!subject) {
    throw createHttpError(400, '邮件主题不能为空', 'MESSAGE_SUBJECT_REQUIRED')
  }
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
    attachments,
    ...(typeof body.inReplyTo !== 'undefined' ? { inReplyTo: normalizeMessageIdHeaderLocal(body.inReplyTo, 'inReplyTo') } : {}),
    ...(typeof body.references !== 'undefined' ? { references: normalizeMessageReferencesLocal(body.references) } : {}),
  }
}
