import { formatAttachmentSize } from '~/composables/useMailFormatters'
import type { EmailDetail } from '~/types/mail'

export type MailAttachmentItem = NonNullable<EmailDetail['attachments']>[number]

const LARGE_ATTACHMENT_CONFIRM_BYTES = 10 * 1024 * 1024
const highRiskAttachmentExtensions = new Set([
  'com', 'cpl', 'dll', 'exe', 'hta', 'jse', 'lnk', 'msi', 'pif', 'scr', 'vbs', 'wsf',
])
const scriptAttachmentExtensions = new Set(['app', 'bat', 'cmd', 'dmg', 'jar', 'js', 'ps1', 'py', 'sh'])
const watchedAttachmentExtensions = new Set(['7z', 'docm', 'gz', 'iso', 'rar', 'tar', 'xlsm', 'zip'])
const safePreviewContentTypes = new Set([
  'application/pdf',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'text/plain',
])

export function attachmentRisk(filename: string, contentType: string) {
  const extension = getFileExtension(filename)
  const normalizedContentType = contentType.toLowerCase()
  if (
    highRiskAttachmentExtensions.has(extension)
    || normalizedContentType.startsWith('application/x-msdownload')
    || normalizedContentType.startsWith('application/x-msdos-program')
  ) {
    return { level: 'danger' as const, label: '高风险类型', message: '请确认来源可信后再打开' }
  }
  if (
    scriptAttachmentExtensions.has(extension)
    || normalizedContentType.startsWith('application/x-sh')
    || normalizedContentType.startsWith('application/x-bat')
    || normalizedContentType.startsWith('text/x-shellscript')
  ) {
    return { level: 'warning' as const, label: '脚本文件', message: '运行前请先检查脚本内容与发件人来源' }
  }
  if (
    watchedAttachmentExtensions.has(extension)
    || normalizedContentType === 'application/zip'
    || normalizedContentType === 'application/gzip'
    || normalizedContentType === 'application/x-7z-compressed'
    || normalizedContentType === 'application/x-rar-compressed'
    || normalizedContentType === 'application/x-tar'
    || normalizedContentType.includes('macroenabled')
  ) {
    return { level: 'warning' as const, label: '需谨慎', message: '压缩包或宏文档可能包含可执行内容' }
  }
  return null
}

export function attachmentScanLabel(status?: string | null) {
  if (status === 'clean') return '扫描通过'
  if (status === 'infected') return '扫描拦截'
  if (status === 'skipped') return '未扫描'
  return '待扫描'
}

export function attachmentScanClass(status?: string | null) {
  if (status === 'clean') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200'
  if (status === 'infected') return 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-200'
  if (status === 'skipped') return 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
  return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200'
}

export function canPreviewAttachment(attachment: MailAttachmentItem) {
  return safePreviewContentTypes.has((attachment.contentType || '').toLowerCase())
    && attachment.previewStatus !== 'error'
    && attachment.previewStatus !== 'unavailable'
}

export function previewAttachmentUrl(attachment: MailAttachmentItem | null) {
  return attachment?.id ? `/api/attachments/${attachment.id}?preview=1` : ''
}

export function isPdfAttachment(attachment: MailAttachmentItem) {
  return (attachment.contentType || '').toLowerCase() === 'application/pdf'
    || (attachment.filename || '').toLowerCase().endsWith('.pdf')
}

export function attachmentPreviewLabel(attachment: MailAttachmentItem) {
  if (!isPdfAttachment(attachment)) return ''
  if (attachment.previewStatus === 'ready' && attachment.pdfPageCount) return `PDF ${attachment.pdfPageCount} 页`
  if (attachment.previewStatus === 'error') return 'PDF 预览解析失败'
  if (attachment.previewStatus === 'unavailable') return 'PDF 内容不可预览'
  return 'PDF'
}

export function attachmentTypeGroup(attachment: MailAttachmentItem) {
  const contentType = (attachment.contentType || '').toLowerCase()
  const extension = getFileExtension(attachment.filename || '')
  if (isPdfAttachment(attachment)) return 'pdf'
  if (contentType.startsWith('image/')) return 'image'
  if (watchedAttachmentExtensions.has(extension)
    || contentType === 'application/zip'
    || contentType === 'application/gzip'
    || contentType === 'application/x-7z-compressed'
    || contentType === 'application/x-rar-compressed'
    || contentType === 'application/x-tar') return 'archive'
  return 'other'
}

export function attachmentNeedsDownloadConfirmation(attachment: MailAttachmentItem) {
  return Boolean(
    (attachment.size ?? 0) > LARGE_ATTACHMENT_CONFIRM_BYTES
    || attachment.scanStatus === 'skipped'
    || attachmentRisk(attachment.filename || '附件', attachment.contentType || ''),
  )
}

export function attachmentDownloadConfirmationReasons(attachment: MailAttachmentItem) {
  const reasons: string[] = []
  if ((attachment.size ?? 0) > LARGE_ATTACHMENT_CONFIRM_BYTES) reasons.push(`文件较大：${formatAttachmentSize(attachment.size)}。`)
  if (attachment.scanStatus === 'skipped') reasons.push('安全扫描已跳过，请确认来源可信。')
  const risk = attachmentRisk(attachment.filename || '附件', attachment.contentType || '')
  if (risk) reasons.push(`${risk.label}：${risk.message}。`)
  return reasons
}

export function parseDownloadError(text: string) {
  if (!text) return ''
  try {
    const parsed = JSON.parse(text)
    return parsed?.message || parsed?.statusMessage || parsed?.data?.message || ''
  } catch {
    return text.slice(0, 200)
  }
}

export function filenameFromContentDisposition(value: string | null) {
  if (!value) return ''
  const encoded = value.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (encoded) return decodeURIComponent(encoded)
  return value.match(/filename="([^"]+)"/i)?.[1] ?? ''
}

export function getDownloadErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '下载失败'
}

function getFileExtension(filename: string) {
  const lastSegment = filename.toLowerCase().split(/[\\/]/).pop() ?? ''
  const dotIndex = lastSegment.lastIndexOf('.')
  return dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : ''
}
