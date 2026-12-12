import type Router from '@koa/router'
import {
  buildContentDisposition,
  buildInlineContentDisposition,
  formatBytes,
  isPreviewSafeContentType,
} from './files.js'
import { MAX_ATTACHMENT_DOWNLOAD_BYTES } from './limits.js'
import { assertAttachmentDownloadAllowed, buildAttachmentAuditMetadata } from './serializer.js'
import { buildDownloadAllAttachmentsPackage } from './archive.js'
import { buildStoredZip } from '../../../../../server/utils/zip.js'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { readStoredAttachmentContent } from '../../../../../server/utils/attachments.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAttachmentsDownload(router: Router) {
  router.get('/api/attachments/:id', async (ctx) => {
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
        scanStatus: true,
        scanVerdict: true,
        scanDetail: true,
        pdfPageCount: true,
        previewStatus: true,
        previewError: true,
      },
    })

    if (!attachment) {
      throw createHttpError(404, '附件不存在', 'ATTACHMENT_NOT_FOUND')
    }

    const user = await requireAccountPermission(ctx, attachment.accountId, attachment.emailId ? 'canRead' : 'canSend')

    try {
      const content = await readStoredAttachmentContent(attachment)
      if (!content) {
        throw createHttpError(404, '附件内容不可下载', 'ATTACHMENT_CONTENT_UNAVAILABLE')
      }
      assertAttachmentDownloadAllowed(attachment)
      if (attachment.size > MAX_ATTACHMENT_DOWNLOAD_BYTES) {
        throw createHttpError(413, `附件超过系统下载上限 ${formatBytes(MAX_ATTACHMENT_DOWNLOAD_BYTES)}`, 'ATTACHMENT_DOWNLOAD_TOO_LARGE', {
          maxBytes: MAX_ATTACHMENT_DOWNLOAD_BYTES,
        })
      }

      const contentType = attachment.contentType || 'application/octet-stream'
      const wantsPreview = ctx.query.preview === '1' || ctx.query.preview === 'true'
      ctx.set('content-type', contentType)
      ctx.set('content-length', String(content.length))
      ctx.set('content-disposition', wantsPreview && isPreviewSafeContentType(contentType)
        ? buildInlineContentDisposition(attachment.filename)
        : buildContentDisposition(attachment.filename))
      ctx.set('x-content-type-options', 'nosniff')
      ctx.set('x-koi-untrusted-content', 'true')
      ctx.set('x-koi-safety-note', encodeURIComponent('附件内容来自邮件外部输入，请仅在确认来源可信后打开。'))
      ctx.set('x-koi-attachment-preview', wantsPreview && isPreviewSafeContentType(contentType) ? 'safe-inline' : 'download')

      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'attachment.download',
        targetType: 'mailAttachment',
        targetId: attachment.id,
        accountId: attachment.accountId,
        metadata: buildAttachmentAuditMetadata(attachment),
      })

      ctx.body = content
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'attachment.download',
        targetType: 'mailAttachment',
        targetId: attachment.id,
        accountId: attachment.accountId,
        status: 'failure',
        errorSummary: error instanceof Error ? error.message : '附件下载失败',
        metadata: buildAttachmentAuditMetadata(attachment),
      })
      throw error
    }
  })

  router.get('/api/emails/:id/attachments/download-all', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    }

    const email = await prisma.email.findUnique({
      where: { id },
      select: {
        id: true,
        accountId: true,
        subject: true,
        attachments: {
          select: {
            id: true,
            filename: true,
            contentType: true,
            size: true,
            // 不选 content：BLOB 由打包流程按 id 懒加载，避免整批读进内存。
            contentPath: true,
            scanStatus: true,
            scanVerdict: true,
            scanDetail: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })

    if (!email) {
      throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    }

    const user = await requireAccountPermission(ctx, email.accountId, 'canRead')

    try {
      const packaged = await buildDownloadAllAttachmentsPackage(email.attachments, MAX_ATTACHMENT_DOWNLOAD_BYTES)
      const zip = buildStoredZip(packaged.entries)
      const filename = `attachments-${email.id}.zip`

      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: packaged.skipped.length ? 'attachment.download_all.partial' : 'attachment.download_all',
        targetType: 'email',
        targetId: email.id,
        accountId: email.accountId,
        metadata: {
          subject: email.subject,
          packagedCount: packaged.packaged.length,
          skippedCount: packaged.skipped.length,
          packaged: packaged.packaged,
          skipped: packaged.skipped,
        },
      })

      ctx.set('content-type', 'application/zip')
      ctx.set('content-length', String(zip.length))
      ctx.set('content-disposition', buildContentDisposition(filename))
      ctx.set('x-content-type-options', 'nosniff')
      ctx.set('x-koi-untrusted-content', 'true')
      ctx.set('x-koi-safety-note', encodeURIComponent('附件内容来自邮件外部输入，请仅在确认来源可信后打开。'))
      ctx.body = zip
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'attachment.download_all',
        targetType: 'email',
        targetId: email.id,
        accountId: email.accountId,
        status: 'failure',
        errorSummary: error instanceof Error ? error.message : '附件打包下载失败',
        metadata: {
          subject: email.subject,
          attachmentCount: email.attachments.length,
        },
      })
      throw error
    }
  })
}
