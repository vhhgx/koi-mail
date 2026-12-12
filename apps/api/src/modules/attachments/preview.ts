import { extractPdfPageCount, isPdfAttachment } from '../../../../../server/utils/attachments.js'
import { type AttachmentPreviewMetadata } from './types.js'

export function inspectAttachmentPreviewLocal(filename: string, contentType: string, content: Buffer | null): AttachmentPreviewMetadata {
  if (!isPdfAttachment(filename, contentType)) {
    return { pdfPageCount: null, previewStatus: null, previewError: null }
  }
  if (!content) {
    return { pdfPageCount: null, previewStatus: 'unavailable', previewError: 'PDF 内容未保存，无法预览' }
  }
  const pageCount = extractPdfPageCount(content)
  if (pageCount > 0) {
    return { pdfPageCount: pageCount, previewStatus: 'ready', previewError: null }
  }
  return { pdfPageCount: null, previewStatus: 'error', previewError: '无法解析 PDF 页数，仍可下载原文件' }
}
