import { createApiError } from './route-errors'

type ContactPayload = {
  email?: unknown
  displayName?: unknown
  company?: unknown
  notes?: unknown
  labels?: unknown
  scope?: unknown
}

export function normalizeContactPayload(input: unknown, options: { allowScope: boolean }) {
  const body = asRecord(input)
  const scope = options.allowScope ? normalizeScope(body.scope) : 'personal'

  return {
    email: normalizeEmail(body.email),
    displayName: normalizeOptionalText(body.displayName, '联系人名称', 120),
    company: normalizeOptionalText(body.company, '公司', 120),
    notes: normalizeOptionalText(body.notes, '备注', 1000),
    labels: normalizeLabels(body.labels),
    scope,
  }
}

export function normalizeContactPatchPayload(input: unknown, options: { allowScope: boolean }) {
  const body = asRecord(input)
  const result: {
    email?: string
    displayName?: string | null
    company?: string | null
    notes?: string | null
    labels?: string[]
    scope?: 'personal' | 'shared'
  } = {}

  if (typeof body.email !== 'undefined') result.email = normalizeEmail(body.email)
  if (typeof body.displayName !== 'undefined') result.displayName = normalizeOptionalText(body.displayName, '联系人名称', 120)
  if (typeof body.company !== 'undefined') result.company = normalizeOptionalText(body.company, '公司', 120)
  if (typeof body.notes !== 'undefined') result.notes = normalizeOptionalText(body.notes, '备注', 1000)
  if (typeof body.labels !== 'undefined') result.labels = normalizeLabels(body.labels)
  if (options.allowScope && typeof body.scope !== 'undefined') result.scope = normalizeScope(body.scope)

  return result
}

export function normalizeContactSearchQuery(query: Record<string, unknown>) {
  const q = typeof query.q === 'string' ? query.q.trim() : ''
  const scope = typeof query.scope === 'string' ? query.scope.trim() : ''

  if (q.length > 120 || /[\u0000-\u001f]/.test(q)) {
    throw createApiError(400, 'CONTACT_SEARCH_INVALID', '联系人搜索关键词格式不正确', { maxLength: 120 })
  }
  if (scope && scope !== 'personal' && scope !== 'shared' && scope !== 'all') {
    throw createApiError(400, 'CONTACT_SCOPE_INVALID', '联系人范围不正确')
  }

  return {
    q,
    scope: scope || 'all',
    take: normalizeTake(query.take),
  }
}

function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'CONTACT_EMAIL_REQUIRED', '联系人邮箱不能为空')
  }

  const email = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw createApiError(400, 'CONTACT_EMAIL_INVALID', '联系人邮箱格式不正确')
  }

  return email
}

function normalizeOptionalText(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field}必须是文本`, { field })
  }

  const text = value.trim()
  if (!text) return null
  if (text.length > maxLength || /[\u0000-\u001f]/.test(text)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength })
  }

  return text
}

function normalizeLabels(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return []
  if (!Array.isArray(value)) {
    throw createApiError(400, 'CONTACT_LABELS_INVALID', '联系人标签必须是数组')
  }

  return [...new Set(value.map((item) => {
    if (typeof item !== 'string') {
      throw createApiError(400, 'CONTACT_LABEL_INVALID', '联系人标签包含无效项')
    }
    const label = item.trim()
    if (!label || label.length > 40 || /[\u0000-\u001f]/.test(label)) {
      throw createApiError(400, 'CONTACT_LABEL_INVALID', '联系人标签包含无效项', { maxLength: 40 })
    }
    return label
  }))].slice(0, 12)
}

function normalizeScope(value: unknown): 'personal' | 'shared' {
  if (typeof value === 'undefined' || value === '') return 'personal'
  if (value !== 'personal' && value !== 'shared') {
    throw createApiError(400, 'CONTACT_SCOPE_INVALID', '联系人范围不正确')
  }
  return value
}

function normalizeTake(value: unknown) {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value)
  if (!Number.isFinite(parsed)) return 50
  return Math.max(1, Math.min(100, parsed))
}

function asRecord(value: unknown): ContactPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  return value as ContactPayload
}
