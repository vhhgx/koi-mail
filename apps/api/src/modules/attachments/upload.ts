import type Koa from 'koa'
import type Router from '@koa/router'
import { asOptionalRecord, normalizeOptionalId } from '../../shared/request.js'
import { assertWritableAccount } from '../compose/validation.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { createUploadedDraftAttachmentLocal } from './drafts.js'
import { inspectAttachmentPreviewLocal } from './preview.js'
import { mapAttachmentRecord } from './serializer.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { readStoredAttachmentContent } from '../../../../../server/utils/attachments.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { scanAttachmentContentLocal } from './scanner.js'
import { type UploadedFile } from './types.js'
import { upload } from '../../middleware/upload.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAttachmentsUpload(router: Router) {
  router.post('/api/attachments', async (ctx, next) => {
    await requireUser(ctx)
    await next()
  }, upload.single('file'), async (ctx) => {
    const file = (ctx as Koa.Context & { file?: UploadedFile }).file
    const body = asOptionalRecord(ctx.request.body)
    const accountId = normalizeOptionalId(body.accountId, 'accountId') ?? ''
    if (!accountId) {
      throw createHttpError(400, '发件邮箱不能为空', 'ACCOUNT_ID_REQUIRED')
    }
    if (!file?.buffer?.length) {
      throw createHttpError(400, '请选择要上传的附件', 'ATTACHMENT_UPLOAD_REQUIRED')
    }

    const user = await requireAccountPermission(ctx, accountId, 'canSend')
    try {
      await assertWritableAccount(accountId)
      const attachment = await createUploadedDraftAttachmentLocal(accountId, {
        filename: file.originalname || 'attachment',
        contentType: file.mimetype || 'application/octet-stream',
        size: file.buffer.length,
        contentBase64: file.buffer.toString('base64'),
      })

      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'attachment.upload',
        targetType: 'mailAttachment',
        targetId: attachment.id,
        accountId,
        metadata: {
          filename: attachment.filename,
          contentType: attachment.contentType,
          size: attachment.size,
        },
      })

      ctx.body = { attachment: mapAttachmentRecord(attachment as unknown as Record<string, unknown>) }
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'attachment.upload',
        accountId,
        status: 'failure',
        errorSummary: getUnknownErrorMessage(error),
        metadata: {
          filename: file.originalname || null,
          contentType: file.mimetype || null,
          size: file.buffer.length,
        },
      })
      throw error
    }
  })

  router.post('/api/attachments/:id/scan', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '附件 ID 不能为空', 'ATTACHMENT_ID_REQUIRED')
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
        contentPath: true,
      },
    })
    if (!attachment) {
      throw createHttpError(404, '附件不存在', 'ATTACHMENT_NOT_FOUND')
    }

    const user = await requireAccountPermission(ctx, attachment.accountId, attachment.emailId ? 'canRead' : 'canSend')
    try {
      const content = await readStoredAttachmentContent(attachment)
      const scan = await scanAttachmentContentLocal(attachment.filename, attachment.contentType, content)
      const preview = inspectAttachmentPreviewLocal(attachment.filename, attachment.contentType, content)
      const updated = await prisma.mailAttachment.update({
        where: { id },
        data: { ...scan, ...preview },
      })

      await writeAuditLog(ctx, {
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

      ctx.body = {
        attachment: {
          id: updated.id,
          scanStatus: updated.scanStatus,
          scanVerdict: updated.scanVerdict,
          scanDetail: updated.scanDetail,
          scannedAt: updated.scannedAt,
        },
      }
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'attachment.scan',
        targetType: 'mailAttachment',
        targetId: attachment.id,
        accountId: attachment.accountId,
        status: 'failure',
        errorSummary: getUnknownErrorMessage(error),
        metadata: {
          filename: attachment.filename,
          size: attachment.size,
        },
      })
      throw error
    }
  })
}
