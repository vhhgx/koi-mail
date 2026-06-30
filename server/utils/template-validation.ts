import { createApiError } from './route-errors'

type SignaturePayload = {
  name?: unknown
  accountId?: unknown
  contentText?: unknown
  isDefault?: unknown
}

type TemplatePayload = {
  name?: unknown
  category?: unknown
  subject?: unknown
  bodyText?: unknown
}

export function normalizeSignaturePayload(input: unknown) {
  const body = asRecord<SignaturePayload>(input)
  return {
    name: normalizeRequiredText(body.name, '签名名称', 80),
    accountId: normalizeOptionalId(body.accountId, '邮箱账号', 80),
    contentText: normalizeRequiredText(body.contentText, '签名内容', 5000),
    isDefault: normalizeBoolean(body.isDefault),
  }
}

export function normalizeSignaturePatchPayload(input: unknown) {
  const body = asRecord<SignaturePayload>(input)
  const result: {
    name?: string
    accountId?: string | null
    contentText?: string
    isDefault?: boolean
  } = {}

  if (typeof body.name !== 'undefined') result.name = normalizeRequiredText(body.name, '签名名称', 80)
  if (typeof body.accountId !== 'undefined') result.accountId = normalizeOptionalId(body.accountId, '邮箱账号', 80)
  if (typeof body.contentText !== 'undefined') result.contentText = normalizeRequiredText(body.contentText, '签名内容', 5000)
  if (typeof body.isDefault !== 'undefined') result.isDefault = normalizeBoolean(body.isDefault)

  return result
}

export function normalizeTemplatePayload(input: unknown) {
  const body = asRecord<TemplatePayload>(input)
  return {
    name: normalizeRequiredText(body.name, '模板名称', 80),
    category: normalizeOptionalText(body.category, '模板分类', 60),
    subject: normalizeOptionalText(body.subject, '模板主题', 200),
    bodyText: normalizeRequiredText(body.bodyText, '模板正文', 10000),
  }
}

export function normalizeTemplatePatchPayload(input: unknown) {
  const body = asRecord<TemplatePayload>(input)
  const result: {
    name?: string
    category?: string | null
    subject?: string | null
    bodyText?: string
  } = {}

  if (typeof body.name !== 'undefined') result.name = normalizeRequiredText(body.name, '模板名称', 80)
  if (typeof body.category !== 'undefined') result.category = normalizeOptionalText(body.category, '模板分类', 60)
  if (typeof body.subject !== 'undefined') result.subject = normalizeOptionalText(body.subject, '模板主题', 200)
  if (typeof body.bodyText !== 'undefined') result.bodyText = normalizeRequiredText(body.bodyText, '模板正文', 10000)

  return result
}

function normalizeRequiredText(value: unknown, field: string, maxLength: number) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_REQUIRED', `${field}不能为空`, { field })
  }
  const text = value.trim()
  if (!text || text.length > maxLength || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength })
  }
  return text
}

function normalizeOptionalText(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  return normalizeRequiredText(value, field, maxLength)
}

function normalizeOptionalId(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return null
  if (typeof value !== 'string' || value.length > maxLength || /[\u0000-\u001f]/.test(value)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength })
  }
  return value
}

function normalizeBoolean(value: unknown) {
  return value === true || value === 'true'
}

function asRecord<T>(value: unknown): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {} as T
  }
  return value as T
}
