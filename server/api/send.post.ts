import { sendMail } from '../utils/real-mail'
import { assertWritableAccount } from '../utils/message-list-validation'
import { normalizeSendPayload } from '../utils/message-validation'
import { requireAccountPermission } from '../utils/auth'
import { prisma } from '../utils/prisma'
import { assertOutgoingAttachmentLimits, attachmentRecordsToOutgoing, getOutgoingAttachmentsByIds } from '../utils/attachments'
import { auditFailure, auditSuccess, errorSummary } from '../utils/audit'
import { createApiError } from '../utils/route-errors'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const message = normalizeSendPayload(body)
  const user = await requireAccountPermission(event, message.accountId, 'canSend')
  try {
    await assertWritableAccount(message.accountId)
    const requestedAttachmentIds = Array.isArray(body?.draftAttachmentIds)
      ? body.draftAttachmentIds.filter((value: unknown) => typeof value === 'string')
      : []

    if (typeof body?.draftId === 'string' && body.draftId) {
      const draft = await prisma.draftMessage.findUnique({
        where: { id: body.draftId },
        include: { attachments: true },
      })
      if (draft) {
        if (draft.accountId !== message.accountId) {
          throw createApiError(400, 'DRAFT_ACCOUNT_MISMATCH', '草稿与发件邮箱不一致')
        }
        const allowedIds = Array.isArray(body.draftAttachmentIds)
          ? new Set(body.draftAttachmentIds.filter((value: unknown) => typeof value === 'string'))
          : null
        const draftAttachments = allowedIds
          ? draft.attachments.filter((attachment) => allowedIds.has(attachment.id))
          : draft.attachments
        message.attachments = [
          ...attachmentRecordsToOutgoing(draftAttachments),
          ...message.attachments,
        ]
      }
      const draftAttachmentIds = new Set(draft?.attachments.map((attachment) => attachment.id) ?? [])
      const newlyUploadedIds = requestedAttachmentIds.filter((id: string) => !draftAttachmentIds.has(id))
      if (newlyUploadedIds.length) {
        message.attachments = [
          ...await getOutgoingAttachmentsByIds(message.accountId, newlyUploadedIds),
          ...message.attachments,
        ]
      }
    } else if (requestedAttachmentIds.length) {
      message.attachments = [
        ...await getOutgoingAttachmentsByIds(message.accountId, requestedAttachmentIds),
        ...message.attachments,
      ]
    }
    assertOutgoingAttachmentLimits(message.attachments)

    const result = await sendMail(message)
    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'mail.send.success',
      targetType: 'sentMessage',
      targetId: typeof result?.messageId === 'string' ? result.messageId : null,
      accountId: message.accountId,
      metadata: {
        to: message.to,
        cc: message.cc,
        bcc: message.bcc,
        subject: message.subject,
        attachmentCount: message.attachments.length,
        draftId: typeof body?.draftId === 'string' ? body.draftId : null,
      },
    })
    return result
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'mail.send.failure',
      accountId: message.accountId,
      errorSummary: errorSummary(error),
      metadata: {
        to: message.to,
        subject: message.subject,
      },
    })
    throw error
  }
})
