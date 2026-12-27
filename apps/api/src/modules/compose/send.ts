import type Router from '@koa/router'
import {
  assertOutgoingAttachmentLimits,
  normalizeAttachmentIds,
  prepareSentAttachmentRecords,
  summarizeOutgoingAttachments,
} from '../../../../../server/utils/attachments.js'
import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { getOutgoingAttachmentsByIdsLocal } from '../attachments/drafts.js'
import { normalizeSendPayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { runSendBridge } from '../../bridges/send.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerComposeSend(router: Router) {
  router.post('/api/send', async (ctx) => {
    const body = asRecord(ctx.request.body)
    const message = normalizeSendPayload(body)
    const user = await requireAccountPermission(ctx, message.accountId, 'canSend')

    try {
      const uploadedAttachmentIds = normalizeAttachmentIds(body.draftAttachmentIds ?? [])
      const uploadedAttachments = await getOutgoingAttachmentsByIdsLocal(message.accountId, uploadedAttachmentIds)
      const outgoingMessage = {
        ...message,
        attachments: [
          ...message.attachments,
          ...uploadedAttachments,
        ],
      }
      assertOutgoingAttachmentLimits(outgoingMessage.attachments)

      const scheduledAtRaw = typeof body.scheduledAt === 'string' && body.scheduledAt.trim() ? new Date(body.scheduledAt) : null
      const scheduledAt = scheduledAtRaw && Number.isFinite(scheduledAtRaw.getTime()) && scheduledAtRaw.getTime() > Date.now() + 10_000
        ? scheduledAtRaw
        : null
      if (body.scheduledAt != null && !scheduledAt) {
        throw createHttpError(400, '定时时间无效或已过期，请重新选择发送时间', 'SCHEDULE_INVALID')
      }
      const followUpAtRaw = typeof body.followUpAt === 'string' && body.followUpAt.trim() ? new Date(body.followUpAt) : null
      const followUpAt = followUpAtRaw && Number.isFinite(followUpAtRaw.getTime()) ? followUpAtRaw : null

      if (scheduledAt) {
        // 附件与定时记录必须同一次写入：草稿随后会被删除，分开写一旦中途失败附件就丢了。
        const attachmentRecords = await prepareSentAttachmentRecords(message.accountId, outgoingMessage.attachments)
        const scheduled = await prisma.sentMessage.create({
          data: {
            accountId: message.accountId,
            to: message.to ?? '',
            cc: message.cc || null,
            bcc: message.bcc || null,
            subject: message.subject,
            bodyText: message.bodyText || null,
            bodyHtml: message.bodyHtml || null,
            status: 'scheduled',
            scheduledAt,
            scheduledByUserId: user.id,
            senderUserId: user.id,
            inReplyTo: message.inReplyTo,
            referencesJson: JSON.stringify(message.references ?? []),
            followUpDelayMs: followUpAt ? Math.max(0, followUpAt.getTime() - Date.now()) : null,
            ...(attachmentRecords.length ? { attachments: { create: attachmentRecords } } : {}),
          },
        })
        await writeAuditLog(ctx, {
          actorType: 'user',
          actorId: user.id,
          actorEmail: user.email,
          action: 'mail.send.scheduled',
          targetType: 'sentMessage',
          targetId: scheduled.id,
          accountId: message.accountId,
          metadata: {
            to: message.to,
            cc: message.cc,
            bcc: message.bcc,
            subject: message.subject,
            scheduledAt: scheduledAt.toISOString(),
            ...summarizeOutgoingAttachments(outgoingMessage.attachments),
          },
        })
        ctx.body = { ok: true, scheduled: true, sentMessage: scheduled }
        return
      }

      const result = await runSendBridge({ ...outgoingMessage, senderUserId: user.id, followUpDelayMs: followUpAt ? Math.max(0, followUpAt.getTime() - Date.now()) : undefined })
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: result.partial ? 'mail.send.partial' : 'mail.send.success',
        status: result.partial ? 'partial' : 'success',
        errorSummary: result.warning,
        accountId: message.accountId,
        targetType: 'sentMessage',
        targetId: result.messageId,
        metadata: {
          to: message.to,
          cc: message.cc,
          bcc: message.bcc,
          subject: message.subject,
          ...summarizeOutgoingAttachments(outgoingMessage.attachments),
        },
      })
      ctx.body = result
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'mail.send.failure',
        accountId: message.accountId,
        status: 'failure',
        errorSummary: error instanceof Error ? error.message : '发信失败',
        metadata: {
          to: message.to,
          subject: message.subject,
          attachmentCount: message.attachments.length,
        },
      })
      throw error
    }
  })
}
