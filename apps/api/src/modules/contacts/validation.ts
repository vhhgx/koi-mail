import { asRecord, normalizeOptionalPlainText } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

export function normalizeContactSearchQuery(query: Record<string, unknown>) {
  const q = typeof query.q === 'string' ? query.q.trim() : ''
  const scope = typeof query.scope === 'string' ? query.scope.trim() : ''

  if (q.length > 120 || /[\u0000-\u001f]/.test(q)) {
    throw createHttpError(400, '联系人搜索关键词格式不正确', 'CONTACT_SEARCH_INVALID', { maxLength: 120 })
  }
  if (scope && scope !== 'personal' && scope !== 'shared' && scope !== 'all') {
    throw createHttpError(400, '联系人范围不正确', 'CONTACT_SCOPE_INVALID')
  }

  return {
    q,
    scope: scope || 'all',
    take: normalizeContactTake(query.take),
  }
}

function normalizeContactTake(value: unknown) {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value)
  if (!Number.isFinite(parsed)) return 50
  return Math.max(1, Math.min(100, parsed))
}

export function normalizeContactPayload(input: unknown, options: { allowScope: boolean }) {
  const body = asRecord(input)
  const scope = options.allowScope ? normalizeContactScope(body.scope) : 'personal'

  return {
    email: normalizeContactEmail(body.email),
    displayName: normalizeOptionalPlainText(body.displayName, '联系人名称', 120),
    company: normalizeOptionalPlainText(body.company, '公司', 120),
    notes: normalizeOptionalPlainText(body.notes, '备注', 1000),
    labels: normalizeContactLabels(body.labels),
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

  if (typeof body.email !== 'undefined') result.email = normalizeContactEmail(body.email)
  if (typeof body.displayName !== 'undefined') result.displayName = normalizeOptionalPlainText(body.displayName, '联系人名称', 120)
  if (typeof body.company !== 'undefined') result.company = normalizeOptionalPlainText(body.company, '公司', 120)
  if (typeof body.notes !== 'undefined') result.notes = normalizeOptionalPlainText(body.notes, '备注', 1000)
  if (typeof body.labels !== 'undefined') result.labels = normalizeContactLabels(body.labels)
  if (options.allowScope && typeof body.scope !== 'undefined') result.scope = normalizeContactScope(body.scope)

  return result
}

function normalizeContactEmail(value: unknown) {
  if (typeof value !== 'string') {
    throw createHttpError(400, '联系人邮箱不能为空', 'CONTACT_EMAIL_REQUIRED')
  }

  const email = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw createHttpError(400, '联系人邮箱格式不正确', 'CONTACT_EMAIL_INVALID')
  }
  return email
}

function normalizeContactLabels(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return []
  if (!Array.isArray(value)) {
    throw createHttpError(400, '联系人标签必须是数组', 'CONTACT_LABELS_INVALID')
  }

  return [...new Set(value.map((item) => {
    if (typeof item !== 'string') {
      throw createHttpError(400, '联系人标签包含无效项', 'CONTACT_LABEL_INVALID')
    }
    const label = item.trim()
    if (!label || label.length > 40 || /[\u0000-\u001f]/.test(label)) {
      throw createHttpError(400, '联系人标签包含无效项', 'CONTACT_LABEL_INVALID', { maxLength: 40 })
    }
    return label
  }))].slice(0, 12)
}

function normalizeContactScope(value: unknown): 'personal' | 'shared' {
  if (typeof value === 'undefined' || value === '') return 'personal'
  if (value !== 'personal' && value !== 'shared') {
    throw createHttpError(400, '联系人范围不正确', 'CONTACT_SCOPE_INVALID')
  }
  return value
}
