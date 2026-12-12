import { asRecord, normalizeListLimit, normalizeOptionalId } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

export function normalizeEmailUpdatePayload(input: unknown) {
  const body = asRecord(input)
  const payload: {
    isRead?: boolean
    isNew?: boolean
    isFlagged?: boolean
    isDeleted?: boolean
    folder?: string
    labels?: string[]
  } = {}

  if (typeof body.isRead !== 'undefined') payload.isRead = normalizeBoolean(body.isRead, 'isRead')
  if (typeof body.isNew !== 'undefined') payload.isNew = normalizeBoolean(body.isNew, 'isNew')
  if (typeof body.isFlagged !== 'undefined') payload.isFlagged = normalizeBoolean(body.isFlagged, 'isFlagged')
  if (typeof body.isDeleted !== 'undefined') payload.isDeleted = normalizeBoolean(body.isDeleted, 'isDeleted')
  if (typeof body.folder !== 'undefined') payload.folder = normalizeMailboxFolder(body.folder)
  if (typeof body.labels !== 'undefined') payload.labels = normalizeLabels(body.labels)

  return payload
}

function normalizeBoolean(value: unknown, field: string) {
  if (typeof value !== 'boolean') {
    throw createHttpError(400, `${field} 必须是布尔值`, 'BOOLEAN_INVALID', { field })
  }

  return value
}

export function normalizeMailboxFolder(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createHttpError(400, '邮件文件夹不能为空', 'EMAIL_FOLDER_REQUIRED')
  }

  const folder = value.trim()
  if (folder.length > 255 || /[\u0000-\u001f]/.test(folder)) {
    throw createHttpError(400, '邮件文件夹格式不正确', 'EMAIL_FOLDER_INVALID')
  }

  return folder
}

function normalizeLabels(value: unknown) {
  if (!Array.isArray(value)) {
    throw createHttpError(400, '标签必须是数组', 'LABELS_INVALID')
  }
  if (value.length > 20) {
    throw createHttpError(400, '标签数量不能超过 20 个', 'LABELS_INVALID')
  }

  return value.map((label) => {
    if (typeof label !== 'string' || !label.trim()) {
      throw createHttpError(400, '标签不能为空', 'LABEL_INVALID')
    }

    const normalized = label.trim()
    if (normalized.length > 80 || /[\u0000-\u001f]/.test(normalized)) {
      throw createHttpError(400, '标签格式不正确', 'LABEL_INVALID')
    }

    return normalized
  })
}

export function normalizeMessageListQuery(query: Record<string, unknown>) {
  return {
    accountId: normalizeOptionalId(query.accountId, 'accountId'),
    take: normalizeListLimit(query.limit),
  }
}
