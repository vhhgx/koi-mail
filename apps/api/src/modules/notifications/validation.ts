import {
  asRecord,
  normalizeActiveStatus,
  normalizeDefaultBoolean,
  normalizeNullableId,
  normalizeOptionalPlainText,
  normalizeRequiredPlainText,
} from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

export function normalizeNotificationRulePayload(input: unknown) {
  const body = asRecord(input)
  const rule = {
    name: normalizeRequiredPlainText(body.name, '规则名称', 80),
    status: normalizeActiveStatus(body.status),
    accountId: normalizeNullableId(body.accountId, '邮箱账号', 80),
    fromContains: normalizeOptionalPlainText(body.fromContains, '发件人条件', 120),
    subjectContains: normalizeOptionalPlainText(body.subjectContains, '主题条件', 120),
    keyword: normalizeOptionalPlainText(body.keyword, '关键词', 120),
    browserEnabled: normalizeDefaultBoolean(body.browserEnabled, true),
    webhookUrl: normalizeWebhookUrl(body.webhookUrl),
  }

  if (!rule.accountId && !rule.fromContains && !rule.subjectContains && !rule.keyword) {
    throw createHttpError(400, '至少需要设置一个通知条件', 'NOTIFICATION_CONDITION_REQUIRED')
  }
  if (!rule.browserEnabled && !rule.webhookUrl) {
    throw createHttpError(400, '至少需要启用一个通知渠道', 'NOTIFICATION_CHANNEL_REQUIRED')
  }

  return rule
}

function normalizeWebhookUrl(value: unknown) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return null
  if (typeof value !== 'string' || value.length > 1000 || /[\u0000-\u001f]/.test(value)) {
    throw createHttpError(400, 'Webhook URL 格式不正确', 'WEBHOOK_URL_INVALID')
  }
  const text = value.trim()
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw createHttpError(400, 'Webhook URL 格式不正确', 'WEBHOOK_URL_INVALID')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw createHttpError(400, 'Webhook URL 必须使用 HTTP 或 HTTPS', 'WEBHOOK_URL_PROTOCOL_INVALID')
  }
  return text
}
