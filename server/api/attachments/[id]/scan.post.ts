import { auditFailure, auditSuccess, errorSummary } from '../../../utils/audit'
import { requireAccountPermission } from '../../../utils/auth'
import { scanAttachmentContent } from '../../../utils/attachments'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'ATTACHMENT_ID_REQUIRED', '附件 ID 不能为空')
  }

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
    },
  })

  if (!attachment) {
    throw createApiError(404, 'ATTACHMENT_NOT_FOUND', '附件不存在')
  }

  const user = await requireAccountPermission(event, attachment.accountId, attachment.emailId ? 'canRead' : 'canSend')

  try {
    const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, attachment.content ? Buffer.from(attachment.content) : null)
    const updated = await prisma.mailAttachment.update({
      where: { id },
      data: scan,
    })

    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.scan',
      targetType: 'mailAttachment',
      targetId: attachment.id,
      accountId: attachment.accountId,
      metadata: {
        emailId: attachment.emailId,
        sentMessageId: attachment.sentMessageId,
        draftMessageId: attachment.draftMessageId,
        filename: attachment.filename,
        size: attachment.size,
        scanStatus: updated.scanStatus,
        scanVerdict: updated.scanVerdict,
      },
    })

    return {
      attachment: {
        id: updated.id,
        scanStatus: updated.scanStatus,
        scanVerdict: updated.scanVerdict,
        scanDetail: updated.scanDetail,
        scannedAt: updated.scannedAt,
      },
    }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.scan',
      targetType: 'mailAttachment',
      targetId: attachment.id,
      accountId: attachment.accountId,
      errorSummary: errorSummary(error),
      metadata: {
        filename: attachment.filename,
        size: attachment.size,
      },
    })
    throw error
  }
})
