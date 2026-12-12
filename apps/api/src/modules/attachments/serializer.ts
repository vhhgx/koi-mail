import { MAX_ATTACHMENT_DOWNLOAD_BYTES } from './limits.js'
import { createHttpError } from '../../shared/errors.js'
import { formatBytes } from './files.js'

export function mapAttachmentRecord(attachment: Record<string, unknown>) {
  const hasContent = Boolean(attachment.content || attachment.contentPath)
  const size = typeof attachment.size === 'number' ? attachment.size : 0
  const scanStatus = typeof attachment.scanStatus === 'string' ? attachment.scanStatus : 'pending'

  return {
    id: typeof attachment.id === 'string' ? attachment.id : null,
    filename: typeof attachment.filename === 'string' ? attachment.filename : '附件',
    contentType: typeof attachment.contentType === 'string' ? attachment.contentType : 'application/octet-stream',
    size,
    contentId: typeof attachment.contentId === 'string' ? attachment.contentId : null,
    disposition: typeof attachment.disposition === 'string' ? attachment.disposition : null,
    downloadable: hasContent && size <= MAX_ATTACHMENT_DOWNLOAD_BYTES && scanStatus === 'clean',
    downloadUnavailableReason: getAttachmentDownloadUnavailableReason(hasContent, size, scanStatus),
    scanStatus,
    scanVerdict: typeof attachment.scanVerdict === 'string' ? attachment.scanVerdict : null,
    scanDetail: typeof attachment.scanDetail === 'string' ? attachment.scanDetail : null,
    pdfPageCount: typeof attachment.pdfPageCount === 'number' ? attachment.pdfPageCount : null,
    previewStatus: typeof attachment.previewStatus === 'string' ? attachment.previewStatus : null,
    previewError: typeof attachment.previewError === 'string' ? attachment.previewError : null,
  }
}

function getAttachmentDownloadUnavailableReason(hasContent: boolean, size: number, scanStatus: string) {
  if (!hasContent) return '附件内容未保存或已过期'
  if (size > MAX_ATTACHMENT_DOWNLOAD_BYTES) return `附件超过 ${formatBytes(MAX_ATTACHMENT_DOWNLOAD_BYTES)} 下载上限`
  if (scanStatus === 'infected') return '安全扫描发现风险，已阻止下载'
  if (scanStatus !== 'clean') return '安全扫描尚未完成，已阻止下载'
  return null
}

export function assertAttachmentDownloadAllowed(attachment: {
  filename: string
  scanStatus: string
  scanVerdict: string | null
  scanDetail: string | null
}) {
  if (attachment.scanStatus !== 'clean') {
    throw createHttpError(400, `附件 ${attachment.filename} 未通过安全扫描`, attachment.scanStatus === 'infected' ? 'ATTACHMENT_SECURITY_BLOCKED' : 'ATTACHMENT_SCAN_INCOMPLETE', {
      filename: attachment.filename,
      scanVerdict: attachment.scanVerdict,
      scanDetail: attachment.scanDetail,
    })
  }
}

export function buildAttachmentAuditMetadata(attachment: {
  emailId: string | null
  sentMessageId: string | null
  draftMessageId: string | null
  filename: string
  size: number
  scanStatus: string
  scanVerdict: string | null
}) {
  return {
    emailId: attachment.emailId,
    sentMessageId: attachment.sentMessageId,
    draftMessageId: attachment.draftMessageId,
    filename: attachment.filename,
    size: attachment.size,
    scanStatus: attachment.scanStatus,
    scanVerdict: attachment.scanVerdict,
  }
}
