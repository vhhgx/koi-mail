import type Koa from 'koa'
import { createHttpError } from './errors.js'
import { sanitizeEmailHtml } from '../../../../server/utils/html-sanitizer.js'

export function parseJsonArray(value: string | null | undefined): unknown[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function normalizeQueryLimit(value: unknown, fallback: number, max: number) {
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(Math.trunc(parsed), 1), max)
}

export function normalizeBodyLimit(value: unknown, fallback: number, max: number) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(Math.trunc(parsed), 1), max)
}

export function normalizeQueryString(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' && item.trim() ? item.trim() : null
}

export function parseJsonObject(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

export function hasValue(value: unknown) {
  return typeof value === 'string' ? Boolean(value.trim()) : Boolean(value)
}

export function readBearerToken(ctx: Koa.Context) {
  const header = ctx.get('authorization')
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token || null
}

export function normalizeQueryBoolean(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  if (item === 'true') return true
  if (item === 'false') return false
  return null
}

export function deserializeStringArray(value: string | null | undefined) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function normalizeRequiredQueryString(value: unknown, field: string) {
  if (Array.isArray(value)) {
    throw createHttpError(400, `${field} must be provided once`, 'QUERY_FIELD_INVALID')
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw createHttpError(400, `${field} is required`, 'QUERY_FIELD_REQUIRED')
  }
  return value.trim()
}

export function normalizeActiveStatus(value: unknown) {
  if (typeof value === 'undefined' || value === '') return 'active'
  if (value !== 'active' && value !== 'disabled') {
    throw createHttpError(400, '状态值不正确', 'STATUS_INVALID')
  }
  return value
}

export function normalizeOptionalLooseBoolean(value: unknown, code: string, message: string) {
  if (value === null || value === '' || typeof value === 'undefined') return null
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw createHttpError(400, message, code)
}

export function normalizeDefaultBoolean(value: unknown, defaultValue: boolean) {
  if (typeof value === 'undefined' || value === null || value === '') return defaultValue
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw createHttpError(400, '布尔值格式不正确', 'BOOLEAN_INVALID')
}

export function normalizeRequiredPlainText(value: unknown, field: string, maxLength: number) {
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field}不能为空`, 'FIELD_REQUIRED', { field })
  }
  const text = value.trim()
  if (!text || text.length > maxLength || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
    throw createHttpError(400, `${field}格式不正确`, 'FIELD_INVALID', { field, maxLength })
  }
  return text
}

export function normalizeOptionalPlainText(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  return normalizeRequiredPlainText(value, field, maxLength)
}

export function normalizeOptionalRichHtml(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field}必须是字符串`, 'FIELD_INVALID', { field })
  }
  if (value.length > maxLength) {
    throw createHttpError(400, `${field}不能超过 ${maxLength} 个字符`, 'FIELD_TOO_LONG', { field, maxLength })
  }
  const sanitized = sanitizeEmailHtml(value).trim()
  return sanitized || null
}

export function normalizeNullableId(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return null
  if (typeof value !== 'string' || value.length > maxLength || /[\u0000-\u001f]/.test(value)) {
    throw createHttpError(400, `${field}格式不正确`, 'FIELD_INVALID', { field, maxLength })
  }
  return value
}

export function normalizeLooseBoolean(value: unknown) {
  return value === true || value === 'true'
}

export function normalizeOptionalId(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined
  if (Array.isArray(value)) {
    throw createHttpError(400, `${field} 只能提供一次`, 'FIELD_INVALID', { field })
  }
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field} 必须是字符串`, 'FIELD_INVALID', { field })
  }

  const id = value.trim()
  if (!id) return undefined
  if (id.length > 80 || /[\u0000-\u001f]/.test(id)) {
    throw createHttpError(400, `${field} 格式不正确`, 'FIELD_INVALID', { field })
  }
  return id
}

export function normalizeListLimit(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return 100
  if (Array.isArray(value)) {
    throw createHttpError(400, '列表数量只能提供一次', 'LIMIT_INVALID')
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw createHttpError(400, '列表数量必须是正整数', 'LIMIT_INVALID')
  }

  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw createHttpError(400, '列表数量必须在 1 到 200 之间', 'LIMIT_INVALID', { min: 1, max: 200 })
  }
  return limit
}

export function normalizeOptionalQueryString(value: unknown, maxLength: number) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined
  if (Array.isArray(value)) {
    throw createHttpError(400, '参数只能提供一次', 'FIELD_INVALID')
  }
  if (typeof value !== 'string') {
    throw createHttpError(400, '参数必须是字符串', 'FIELD_INVALID')
  }
  const text = value.trim()
  if (!text) return undefined
  if (text.length > maxLength || /[\u0000-\u001f]/.test(text)) {
    throw createHttpError(400, '参数格式不正确', 'FIELD_INVALID')
  }
  return text
}

function normalizeLimit(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return 100
  if (Array.isArray(value) || typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw createHttpError(400, '列表数量必须是正整数', 'LIMIT_INVALID')
  }
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw createHttpError(400, '列表数量必须在 1 到 200 之间', 'LIMIT_INVALID')
  }
  return limit
}

export function normalizeOptionalString(value: unknown, field: string) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field}必须是文本`, 'FIELD_INVALID')
  }

  const text = value.trim()
  if (!text) return null
  if (text.length > 120 || /[\u0000-\u001f]/.test(text)) {
    throw createHttpError(400, `${field}格式不正确`, 'FIELD_INVALID')
  }

  return text
}

export function asRecord(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw createHttpError(400, '请求体必须是对象', 'REQUEST_BODY_INVALID')
  }

  return value as Record<string, unknown>
}

export function asOptionalRecord(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') {
    return {} as Record<string, unknown>
  }

  return asRecord(value)
}

export function getRequestIp(ctx: Koa.Context) {
  return ctx.ip || null
}
