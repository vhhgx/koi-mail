import { MAX_DOWNLOAD_ALL_TOTAL_BYTES } from './limits.js'
import { formatBytes } from './files.js'
import { readAttachmentContentById } from '../../../../../server/utils/attachments.js'
import { type StoredZipEntry, uniqueZipEntryName } from '../../../../../server/utils/zip.js'

export async function buildDownloadAllAttachmentsPackage(attachments: Array<{
  id: string
  filename: string
  size: number
  contentPath: string | null
  scanStatus: string | null
  scanDetail: string | null
}>, maxBytes: number) {
  const usedNames = new Set<string>()
  const entries: StoredZipEntry[] = []
  const packaged: Array<{ id: string, filename: string, zipName: string, size: number, scanStatus: string | null }> = []
  const skipped: Array<{ id: string, filename: string, reason: string, size: number, scanStatus: string | null }> = []

  // 先按元数据筛选再读内容，避免把会被跳过的大附件整份读进内存；
  // 累计总量设帽，防止 50 个接近上限的附件把打包过程放大到数 GB。
  let remainingTotalBytes = MAX_DOWNLOAD_ALL_TOTAL_BYTES
  for (const attachment of attachments) {
    const reason = getDownloadAllSkipReason(attachment, maxBytes, remainingTotalBytes)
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

    const content = await readAttachmentContentById(attachment.id)
    if (!content) {
      skipped.push({
        id: attachment.id,
        filename: attachment.filename,
        reason: '附件内容不可用',
        size: attachment.size,
        scanStatus: attachment.scanStatus,
      })
      continue
    }
    remainingTotalBytes -= content.length

    const zipName = uniqueZipEntryName(attachment.filename, usedNames)
    entries.push({
      name: zipName,
      content,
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

function getDownloadAllSkipReason(attachment: {
  contentPath?: string | null
  size: number
  scanStatus: string | null
  scanDetail: string | null
}, maxBytes: number, remainingTotalBytes = Number.POSITIVE_INFINITY) {
  // 内容是否存在由懒加载阶段判定，这里只看元数据，避免为了判断而先读 BLOB。
  if (attachment.scanStatus === 'infected') return attachment.scanDetail || '安全扫描发现风险'
  if (attachment.scanStatus !== 'clean') return '安全扫描尚未完成'
  if (attachment.size > maxBytes) return `超过系统下载上限 ${formatBytes(maxBytes)}`
  if (attachment.size > remainingTotalBytes) return `超过打包总量上限 ${formatBytes(MAX_DOWNLOAD_ALL_TOTAL_BYTES)}`
  return ''
}
