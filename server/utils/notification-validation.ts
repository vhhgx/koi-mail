import { createApiError } from './route-errors'

type NotificationRulePayload = {
  name?: unknown
  status?: unknown
  accountId?: unknown
  fromContains?: unknown
  subjectContains?: unknown
  keyword?: unknown
  browserEnabled?: unknown
  webhookUrl?: unknown
}

export function normalizeNotificationRulePayload(input: unknown) {
  const body = asRecord(input)
  const rule = {
    name: normalizeRequiredText(body.name, '规则名称', 80),
    status: normalizeStatus(body.status),
    accountId: normalizeOptionalId(body.accountId, '邮箱账号'),
    fromContains: normalizeOptionalText(body.fromContains, '发件人条件', 120),
    subjectContains: normalizeOptionalText(body.subjectContains, '主题条件', 120),
    keyword: normalizeOptionalText(body.keyword, '关键词', 120),
    browserEnabled: normalizeBoolean(body.browserEnabled, true),
    webhookUrl: normalizeWebhookUrl(body.webhookUrl),
  }

  if (!rule.accountId && !rule.fromContains && !rule.subjectContains && !rule.keyword) {
    throw createApiError(400, 'NOTIFICATION_CONDITION_REQUIRED', '至少需要设置一个通知条件')
  }
  if (!rule.browserEnabled && !rule.webhookUrl) {
    throw createApiError(400, 'NOTIFICATION_CHANNEL_REQUIRED', '至少需要启用一个通知渠道')
  }

  return rule
}

export function normalizeNotificationRulePatchPayload(input: unknown) {
  return normalizeNotificationRulePayload(input)
}

function normalizeRequiredText(value: unknown, field: string, maxLength: number) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_REQUIRED', `${field}不能为空`, { field })
  }
  const text = value.trim()
  if (!text || text.length > maxLength || /[\u0000-\u001f]/.test(text)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength })
  }
  return text
}

function normalizeOptionalText(value: unknown, field: string, maxLength: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return null
  return normalizeRequiredText(value, field, maxLength)
}

function normalizeOptionalId(value: unknown, field: string) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return null
  if (typeof value !== 'string' || value.length > 80 || /[\u0000-\u001f]/.test(value)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength: 80 })
  }
  return value
}

function normalizeWebhookUrl(value: unknown) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return null
  if (typeof value !== 'string' || value.length > 1000 || /[\u0000-\u001f]/.test(value)) {
    throw createApiError(400, 'WEBHOOK_URL_INVALID', 'Webhook URL 格式不正确')
  }
  const text = value.trim()
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw createApiError(400, 'WEBHOOK_URL_INVALID', 'Webhook URL 格式不正确')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw createApiError(400, 'WEBHOOK_URL_PROTOCOL_INVALID', 'Webhook URL 必须使用 HTTP 或 HTTPS')
  }
  return text
}

function normalizeStatus(value: unknown) {
  if (typeof value === 'undefined' || value === '') return 'active'
  if (value !== 'active' && value !== 'disabled') {
    throw createApiError(400, 'STATUS_INVALID', '状态值不正确')
  }
  return value
}

function normalizeBoolean(value: unknown, defaultValue: boolean) {
  if (typeof value === 'undefined' || value === null || value === '') return defaultValue
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw createApiError(400, 'BOOLEAN_INVALID', '布尔值格式不正确')
}

function asRecord(value: unknown): NotificationRulePayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return value as NotificationRulePayload
}
