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
