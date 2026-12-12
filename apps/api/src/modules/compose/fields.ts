import { createHttpError } from '../../shared/errors.js'

export function normalizeRequiredString(value: unknown, field: string, maxLength: number) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createHttpError(400, `${field} 不能为空`, 'FIELD_REQUIRED', { field })
  }

  const normalized = value.trim()
  if (normalized.length > maxLength || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw createHttpError(400, `${field} 格式不正确`, 'FIELD_INVALID', { field, maxLength })
  }
  return normalized
}

export function normalizeHeaderString(value: unknown, field: string, maxLength: number) {
  const normalized = normalizeOptionalMessageString(value, field, maxLength)
  if (normalized && /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw createHttpError(400, `${field} 包含非法控制字符`, 'FIELD_INVALID', { field })
  }

  return normalized
}

export function normalizeOptionalMessageString(value: unknown, field: string, maxLength: number) {
  if (value == null) {
    return null
  }
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field} 必须是字符串`, 'FIELD_INVALID', { field })
  }

  const normalized = value.trim()
  if (!normalized) {
    return null
  }
  if (normalized.length > maxLength) {
    throw createHttpError(400, `${field} 不能超过 ${maxLength} 个字符`, 'FIELD_INVALID', { field, maxLength })
  }

  return normalized
}

export function normalizeAddressList(value: unknown, field: string, required: boolean) {
  if (value == null || value === '') {
    if (required) {
      throw createHttpError(400, `${field} 不能为空`, 'MESSAGE_RECIPIENT_REQUIRED', { field })
    }
    return null
  }
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field} 必须是字符串`, 'FIELD_INVALID', { field })
  }

  const parts = value.split(/[;,]/).map((part) => part.trim()).filter(Boolean)
  if (!parts.length) {
    if (required) {
      throw createHttpError(400, `${field} 不能为空`, 'MESSAGE_RECIPIENT_REQUIRED', { field })
    }
    return null
  }

  const invalid = parts.find((part) => !isValidMailbox(part))
  if (invalid) {
    throw createHttpError(400, `${field} 包含无效邮箱地址：${invalid}`, 'MESSAGE_RECIPIENT_INVALID', { field, value: invalid })
  }
  const unsafe = parts.find((part) => /[\u0000-\u001f\u007f]/.test(part))
  if (unsafe) {
    throw createHttpError(400, `${field} 包含非法控制字符`, 'FIELD_INVALID', { field })
  }

  return parts.join(', ')
}

function isValidMailbox(value: string) {
  const angleMatch = value.match(/<([^<>]+)>$/)
  const address = angleMatch?.[1] ?? value
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(address.trim())
}
