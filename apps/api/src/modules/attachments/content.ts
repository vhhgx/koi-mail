import { readAttachmentContentById } from '../../../../../server/utils/attachments.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { createHttpError } from '../../shared/errors.js'
import { getSystemSettingsLocal } from '../../shared/settings.js'
import { formatBytes } from './files.js'
import { assertAttachmentDownloadAllowed, getAttachmentDownloadUnavailableReason } from './serializer.js'

export async function readDownloadableAttachment(
  attachment: Parameters<typeof assertAttachmentDownloadAllowed>[0] & { id: string, size: number },
  maxBytes: number,
) {
  if (attachment.size > maxBytes) {
    throw createHttpError(413, `附件超过系统下载上限 ${formatBytes(maxBytes)}`, 'ATTACHMENT_DOWNLOAD_TOO_LARGE', { maxBytes })
  }
  assertAttachmentDownloadAllowed(attachment)
  const content = await readAttachmentContentById(attachment.id)
  if (!content) {
    throw createHttpError(404, '附件内容不可下载', 'ATTACHMENT_CONTENT_UNAVAILABLE')
  }
  return content
}

type AttachmentMetadata = { id: string, size: number, contentPath: string | null, scanStatus: string }

// 列表只查询是否存在内联内容，不把 BLOB 读入应用。
export async function loadAttachmentMetadata<T extends AttachmentMetadata>(attachments: T[]) {
  const { maxAttachmentDownloadBytes } = await getSystemSettingsLocal()
  const ids = attachments
    .filter(item => !item.contentPath && item.size <= maxAttachmentDownloadBytes)
    .map(item => item.id)
  const stored = ids.length ? await prisma.mailAttachment.findMany({
    where: { id: { in: ids }, content: { not: null } },
    select: { id: true },
  }) : []
  const storedIds = new Set(stored.map(item => item.id))
  const records = attachments.map(({ contentPath, ...item }) => ({
    ...item,
    hasContent: Boolean(contentPath) || storedIds.has(item.id),
  }))
  return { records, maxAttachmentDownloadBytes }
}

export async function mapAgentAttachmentList<T extends AttachmentMetadata>(attachments: T[]) {
  if (!attachments.length) return []
  const { records, maxAttachmentDownloadBytes } = await loadAttachmentMetadata(attachments)
  return records.map(({ hasContent, ...item }) => ({
    ...item,
    downloadable: getAttachmentDownloadUnavailableReason(hasContent, item.size, item.scanStatus, maxAttachmentDownloadBytes) === null,
  }))
}
