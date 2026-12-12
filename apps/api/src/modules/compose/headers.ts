import { createHttpError } from '../../shared/errors.js'

export function normalizeMessageIdHeaderLocal(value: unknown, field: string) {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string') throw createHttpError(400, `${field} 必须是字符串`, 'FIELD_INVALID', { field })
  const normalized = value.trim()
  if (!normalized) return undefined
  if (normalized.length > 998 || /[\r\n\u0000-\u001f\u007f]/.test(normalized)) {
    throw createHttpError(400, `${field} 包含非法控制字符`, 'FIELD_INVALID', { field })
  }
  return normalized
}

export function normalizeMessageReferencesLocal(value: unknown) {
  if (value == null || value === '') return undefined
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\s+/) : null
  if (!items) throw createHttpError(400, 'references 必须是数组或字符串', 'FIELD_INVALID', { field: 'references' })
  const normalized = items
    .map((item) => normalizeMessageIdHeaderLocal(item, 'references'))
    .filter((item): item is string => Boolean(item))
  return normalized.length ? normalized.slice(-20) : undefined
}
