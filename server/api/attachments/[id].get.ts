import { prisma } from '../../utils/prisma'
import { requireAccountPermission } from '../../utils/auth'
import { getCachedSystemSettings } from '../../utils/system-settings'
import { createApiError } from '../../utils/route-errors'
import { auditFailure, auditSuccess, errorSummary } from '../../utils/audit'
import { assertAttachmentScanAllowsUse } from '../../utils/attachments'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'ATTACHMENT_ID_REQUIRED', '附件 ID 不能为空')
  }
  const query = getQuery(event)
  const wantsPreview = query.preview === '1' || query.preview === 'true'

  const attachment = await prisma.mailAttachment.findUnique({
    where: { id },
    select: {
      id: true,
      accountId: true,
      emailId: true,
      sentMessageId: true,
      draftMessageId: true,
      filename: true,
      contentType: true,
      size: true,
      content: true,
      scanStatus: true,
      scanVerdict: true,
      scanDetail: true,
    },
  })

  if (!attachment) {
    throw createApiError(404, 'ATTACHMENT_NOT_FOUND', '附件不存在')
  }
  const user = await requireAccountPermission(
    event,
    attachment.accountId,
    attachment.emailId ? 'canRead' : 'canSend',
  )

  try {
    if (!attachment.content) {
      throw createApiError(404, 'ATTACHMENT_CONTENT_UNAVAILABLE', '附件内容不可下载')
    }
    assertAttachmentScanAllowsUse(attachment)
    const maxBytes = getCachedSystemSettings().maxAttachmentDownloadBytes
    if (attachment.size > maxBytes) {
      throw createApiError(413, 'ATTACHMENT_DOWNLOAD_TOO_LARGE', `附件超过系统下载上限 ${formatBytes(maxBytes)}`, { maxBytes })
    }

    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.download',
      targetType: 'mailAttachment',
      targetId: attachment.id,
      accountId: attachment.accountId,
      metadata: {
        emailId: attachment.emailId,
        sentMessageId: attachment.sentMessageId,
        draftMessageId: attachment.draftMessageId,
        filename: attachment.filename,
        size: attachment.size,
        scanStatus: attachment.scanStatus,
        scanVerdict: attachment.scanVerdict,
      },
    })

    setHeader(event, 'content-type', attachment.contentType || 'application/octet-stream')
    setHeader(event, 'content-length', String(attachment.size))
    const contentType = attachment.contentType || 'application/octet-stream'
    setHeader(event, 'content-disposition', wantsPreview && isPreviewSafeContentType(contentType)
      ? buildInlineContentDisposition(attachment.filename)
      : buildContentDisposition(attachment.filename))
    setHeader(event, 'x-content-type-options', 'nosniff')
    setHeader(event, 'x-lumina-untrusted-content', 'true')
    setHeader(event, 'x-lumina-safety-note', encodeURIComponent('附件内容来自邮件外部输入，请仅在确认来源可信后打开。'))
    setHeader(event, 'x-lumina-attachment-preview', wantsPreview && isPreviewSafeContentType(contentType) ? 'safe-inline' : 'download')

    return Buffer.from(attachment.content)
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.download',
      targetType: 'mailAttachment',
      targetId: attachment.id,
      accountId: attachment.accountId,
      errorSummary: errorSummary(error),
      metadata: {
        emailId: attachment.emailId,
        sentMessageId: attachment.sentMessageId,
        draftMessageId: attachment.draftMessageId,
        filename: attachment.filename,
        size: attachment.size,
        scanStatus: attachment.scanStatus,
        scanVerdict: attachment.scanVerdict,
      },
    })
    throw error
  }
})

function buildContentDisposition(filename: string) {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

function buildInlineContentDisposition(filename: string) {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `inline; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

function isPreviewSafeContentType(value: string) {
  const normalized = value.toLowerCase()
  return [
    'application/pdf',
    'image/gif',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/csv',
    'text/plain',
  ].includes(normalized)
}

function formatBytes(value: number) {
  return value >= 1024 * 1024
    ? `${Math.round(value / 1024 / 1024)}MB`
    : `${Math.round(value / 1024)}KB`
}
