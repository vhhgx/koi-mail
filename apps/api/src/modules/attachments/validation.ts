import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_CONTENT_TYPE_LENGTH,
  MAX_ATTACHMENT_COUNT,
  MAX_ATTACHMENT_FILENAME_LENGTH,
  MAX_TOTAL_ATTACHMENT_BYTES,
  type OutgoingAttachment,
} from '../../../../../server/utils/attachments.js'
import { createHttpError } from '../../shared/errors.js'
import { formatBytes } from './files.js'

export function normalizeOutgoingAttachmentsLocal(value: unknown): OutgoingAttachment[] {
  if (value == null) return []
  if (!Array.isArray(value)) {
    throw createHttpError(400, '附件必须是数组', 'ATTACHMENTS_INVALID')
  }
  if (value.length > MAX_ATTACHMENT_COUNT) {
    throw createHttpError(400, `附件数量不能超过 ${MAX_ATTACHMENT_COUNT} 个`, 'ATTACHMENTS_TOO_MANY', { max: MAX_ATTACHMENT_COUNT })
  }

  let total = 0
  return value.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw createHttpError(400, `附件 ${index + 1} 格式不正确`, 'ATTACHMENT_INVALID', { index })
    }

    const record = item as Record<string, unknown>
    const filename = normalizeAttachmentFilename(record.filename)
    const contentType = normalizeAttachmentContentType(record.contentType)
    const contentBase64 = normalizeAttachmentBase64(record.contentBase64)
    const content = Buffer.from(contentBase64, 'base64')
    const declaredSize = typeof record.size === 'number' && Number.isFinite(record.size)
      ? Math.trunc(record.size)
      : content.length

    if (content.length <= 0) {
      throw createHttpError(400, `附件 ${filename} 为空`, 'ATTACHMENT_EMPTY', { filename })
    }
    if (declaredSize !== content.length) {
      throw createHttpError(400, `附件 ${filename} 大小不一致`, 'ATTACHMENT_SIZE_MISMATCH', { filename })
    }
    if (content.length > MAX_ATTACHMENT_BYTES) {
      throw createHttpError(400, `附件 ${filename} 超过 ${formatBytes(MAX_ATTACHMENT_BYTES)} 限制`, 'ATTACHMENT_TOO_LARGE', { filename, maxBytes: MAX_ATTACHMENT_BYTES })
    }

    total += content.length
    if (total > MAX_TOTAL_ATTACHMENT_BYTES) {
      throw createHttpError(400, `附件总大小不能超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)}`, 'ATTACHMENTS_TOTAL_TOO_LARGE', { maxBytes: MAX_TOTAL_ATTACHMENT_BYTES })
    }

    return {
      filename,
      contentType,
      size: content.length,
      contentBase64,
      content,
    }
  })
}

function normalizeAttachmentFilename(value: unknown) {
  const normalized = typeof value === 'string' && value.trim()
    ? value.trim().replace(/[\\/\u0000-\u001f\u007f]/g, '_')
    : 'attachment'

  return normalized.slice(0, MAX_ATTACHMENT_FILENAME_LENGTH)
}

function normalizeAttachmentContentType(value: unknown) {
  const normalized = typeof value === 'string' && value.trim()
    ? value.trim().toLowerCase()
    : 'application/octet-stream'

  if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(normalized)) {
    return 'application/octet-stream'
  }

  return normalized.slice(0, MAX_ATTACHMENT_CONTENT_TYPE_LENGTH)
}

function normalizeAttachmentBase64(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createHttpError(400, '附件内容不能为空', 'ATTACHMENT_CONTENT_REQUIRED')
  }

  const normalized = value.trim()
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
    throw createHttpError(400, '附件内容不是有效的 base64', 'ATTACHMENT_CONTENT_INVALID')
  }

  return normalized
}
