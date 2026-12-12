import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

export function normalizeMcpArgs(value: unknown) {
  if (typeof value === 'undefined' || value === null) return {}
  return asRecord(value)
}

export function normalizeMcpOptionalString(value: unknown, maxLength: number) {
  if (typeof value === 'undefined' || value === null || value === '') return null
  if (typeof value !== 'string') {
    throw createHttpError(400, '参数必须是字符串', 'FIELD_INVALID')
  }
  const text = value.trim()
  if (!text) return null
  if (text.length > maxLength || /[\u0000-\u001f]/.test(text)) {
    throw createHttpError(400, '参数格式不正确', 'FIELD_INVALID', { maxLength })
  }
  return text
}

export function normalizeMcpOptionalBooleanLocal(value: unknown) {
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (['true', '1', 'yes'].includes(normalized)) return true
  if (['false', '0', 'no'].includes(normalized)) return false
  return null
}

export function normalizeMcpOptionalDateLocal(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    throw createHttpError(400, '日期格式不正确', 'DATE_INVALID', { value })
  }
  return parsed
}
