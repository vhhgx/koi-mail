export function getAttachmentFileExtension(filename: string) {
  const lastSegment = filename.toLowerCase().split(/[\\/]/).pop() ?? ''
  const dotIndex = lastSegment.lastIndexOf('.')
  return dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : ''
}

export function buildContentDisposition(filename: string) {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

export function buildInlineContentDisposition(filename: string) {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `inline; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

export function isPreviewSafeContentType(value: string) {
  return [
    'application/pdf',
    'image/gif',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/csv',
    'text/plain',
  ].includes(value.toLowerCase())
}

export function formatBytes(value: number) {
  return value >= 1024 * 1024
    ? `${Math.round(value / 1024 / 1024)}MB`
    : `${Math.round(value / 1024)}KB`
}
