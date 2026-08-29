import { createApiError } from './route-errors.js'

type EmailUpdatePayload = {
  isRead?: unknown
  isNew?: unknown
  isFlagged?: unknown
  isDeleted?: unknown
  folder?: unknown
  labels?: unknown
}

export function normalizeEmailUpdatePayload(input: EmailUpdatePayload) {
  const payload: {
    isRead?: boolean
    isNew?: boolean
    isFlagged?: boolean
    isDeleted?: boolean
    folder?: string
    labels?: string[]
  } = {}

  if (typeof input.isRead !== 'undefined') payload.isRead = normalizeBoolean(input.isRead, 'isRead')
  if (typeof input.isNew !== 'undefined') payload.isNew = normalizeBoolean(input.isNew, 'isNew')
  if (typeof input.isFlagged !== 'undefined') payload.isFlagged = normalizeBoolean(input.isFlagged, 'isFlagged')
  if (typeof input.isDeleted !== 'undefined') payload.isDeleted = normalizeBoolean(input.isDeleted, 'isDeleted')
  if (typeof input.folder !== 'undefined') payload.folder = normalizeMailboxFolder(input.folder)
  if (typeof input.labels !== 'undefined') payload.labels = normalizeLabels(input.labels)

  return payload
}

export function labelsForFolder(folder: string) {
  return [folder]
}

function normalizeBoolean(value: unknown, field: string) {
  if (typeof value !== 'boolean') {
    throw createApiError(400, 'BOOLEAN_INVALID', `${field} 必须是布尔值`, { field })
  }

  return value
}

export function normalizeMailboxFolder(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createApiError(400, 'EMAIL_FOLDER_REQUIRED', '邮件文件夹不能为空')
  }

  const folder = value.trim()
  if (folder.length > 255 || /[\u0000-\u001f]/.test(folder)) {
    throw createApiError(400, 'EMAIL_FOLDER_INVALID', '邮件文件夹格式不正确')
  }

  return folder
}

function normalizeLabels(value: unknown) {
  if (!Array.isArray(value)) {
    throw createApiError(400, 'LABELS_INVALID', '标签必须是数组')
  }
  if (value.length > 20) {
    throw createApiError(400, 'LABELS_INVALID', '标签数量不能超过 20 个', { max: 20 })
  }

  return value.map((label) => {
    if (typeof label !== 'string' || !label.trim()) {
      throw createApiError(400, 'LABEL_INVALID', '标签不能为空')
    }

    const normalized = label.trim()
    if (normalized.length > 80 || /[\u0000-\u001f]/.test(normalized)) {
      throw createApiError(400, 'LABEL_INVALID', '标签格式不正确')
    }

    return normalized
  })
}
