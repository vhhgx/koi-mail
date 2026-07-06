import { prisma } from '../../../../utils/prisma'
import { requireAccountPermission } from '../../../../utils/auth'
import { getCachedSystemSettings } from '../../../../utils/system-settings'
import { auditFailure, auditSuccess, errorSummary } from '../../../../utils/audit'
import { createApiError } from '../../../../utils/route-errors'
import { buildStoredZip, uniqueZipEntryName, type StoredZipEntry } from '../../../../utils/zip'

type AttachmentRecord = {
  id: string
  filename: string
  contentType: string
  size: number
  content: Uint8Array | null
  scanStatus: string | null
  scanVerdict: string | null
  scanDetail: string | null
}

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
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
          content: true,
          scanStatus: true,
          scanVerdict: true,
          scanDetail: true,
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  if (!email) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const user = await requireAccountPermission(event, email.accountId, 'canRead')
  const maxBytes = getCachedSystemSettings().maxAttachmentDownloadBytes

  try {
    const packaged = buildDownloadAllPackage(email.attachments, maxBytes)
    const zip = buildStoredZip(packaged.entries)
    const filename = `attachments-${email.id}.zip`

    await auditSuccess(event, {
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

    setHeader(event, 'content-type', 'application/zip')
    setHeader(event, 'content-length', String(zip.length))
    setHeader(event, 'content-disposition', buildContentDisposition(filename))
    setHeader(event, 'x-content-type-options', 'nosniff')
    setHeader(event, 'x-lumina-untrusted-content', 'true')
    setHeader(event, 'x-lumina-safety-note', encodeURIComponent('附件内容来自邮件外部输入，请仅在确认来源可信后打开。'))
    return zip
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.download_all',
      targetType: 'email',
      targetId: email.id,
      accountId: email.accountId,
      errorSummary: errorSummary(error),
      metadata: {
        subject: email.subject,
        attachmentCount: email.attachments.length,
      },
    })
    throw error
  }
})

function buildDownloadAllPackage(attachments: AttachmentRecord[], maxBytes: number) {
  const usedNames = new Set<string>()
  const entries: StoredZipEntry[] = []
  const packaged: Array<{ id: string, filename: string, zipName: string, size: number, scanStatus: string | null }> = []
  const skipped: Array<{ id: string, filename: string, reason: string, size: number, scanStatus: string | null }> = []

  for (const attachment of attachments) {
    const reason = getSkipReason(attachment, maxBytes)
    if (reason) {
      skipped.push({
        id: attachment.id,
        filename: attachment.filename,
        reason,
        size: attachment.size,
        scanStatus: attachment.scanStatus,
      })
      continue
    }

    const zipName = uniqueZipEntryName(attachment.filename, usedNames)
    entries.push({
      name: zipName,
      content: Buffer.from(attachment.content as Uint8Array),
    })
    packaged.push({
      id: attachment.id,
      filename: attachment.filename,
      zipName,
      size: attachment.size,
      scanStatus: attachment.scanStatus,
    })
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    packagedCount: packaged.length,
    skippedCount: skipped.length,
    packaged,
    skipped,
  }
  entries.push({
    name: uniqueZipEntryName('manifest.json', usedNames),
    content: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
  })

  return { entries, packaged, skipped }
}

function getSkipReason(attachment: AttachmentRecord, maxBytes: number) {
  if (!attachment.content) return '附件内容不可用'
  if (attachment.scanStatus === 'infected') return attachment.scanDetail || '安全扫描发现风险'
  if (attachment.size > maxBytes) return `超过系统下载上限 ${formatBytes(maxBytes)}`
  return ''
}

function buildContentDisposition(filename: string) {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

function formatBytes(value: number) {
  return value >= 1024 * 1024
    ? `${Math.round(value / 1024 / 1024)}MB`
    : `${Math.round(value / 1024)}KB`
}
