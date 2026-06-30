import { createApiError } from './route-errors'

type RulePayload = {
  name?: unknown
  status?: unknown
  fromContains?: unknown
  toContains?: unknown
  subjectContains?: unknown
  hasAttachment?: unknown
  addLabels?: unknown
  archive?: unknown
  markRead?: unknown
  flag?: unknown
  assignToAgentAccountId?: unknown
}

export function normalizeRulePayload(input: unknown) {
  const body = asRecord(input)
  const rule = {
    name: normalizeRequiredText(body.name, '规则名称', 80),
    status: normalizeStatus(body.status),
    fromContains: normalizeOptionalText(body.fromContains, '发件人条件', 120),
    toContains: normalizeOptionalText(body.toContains, '收件人条件', 120),
    subjectContains: normalizeOptionalText(body.subjectContains, '主题条件', 120),
    hasAttachment: normalizeOptionalBoolean(body.hasAttachment),
    addLabels: normalizeLabels(body.addLabels),
    archive: normalizeBoolean(body.archive),
    markRead: normalizeBoolean(body.markRead),
    flag: normalizeBoolean(body.flag),
    assignToAgentAccountId: normalizeNullableId(body.assignToAgentAccountId, '专属 Agent 邮箱'),
  }

  if (!rule.fromContains && !rule.toContains && !rule.subjectContains && typeof rule.hasAttachment !== 'boolean') {
    throw createApiError(400, 'RULE_CONDITION_REQUIRED', '至少需要设置一个规则条件')
  }
  if (!rule.addLabels.length && !rule.archive && !rule.markRead && !rule.flag && !rule.assignToAgentAccountId) {
    throw createApiError(400, 'RULE_ACTION_REQUIRED', '至少需要设置一个规则动作')
  }

  return rule
}

export function normalizeRulePatchPayload(input: unknown) {
  return normalizeRulePayload(input)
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

function normalizeStatus(value: unknown) {
  if (typeof value === 'undefined' || value === '') return 'active'
  if (value !== 'active' && value !== 'disabled') {
    throw createApiError(400, 'STATUS_INVALID', '状态值不正确')
  }
  return value
}

function normalizeBoolean(value: unknown) {
  return value === true || value === 'true'
}

function normalizeOptionalBoolean(value: unknown) {
  if (value === null || value === '' || typeof value === 'undefined') return null
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw createApiError(400, 'RULE_HAS_ATTACHMENT_INVALID', '附件条件格式不正确')
}

function normalizeNullableId(value: unknown, field: string) {
  if (value === null || value === '' || typeof value === 'undefined') return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field })
  }
  const text = value.trim()
  if (!text || text.length > 80 || /[\u0000-\u001f]/.test(text)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field })
  }
  return text
}

function normalizeLabels(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return []
  if (!Array.isArray(value)) {
    throw createApiError(400, 'LABELS_INVALID', '标签必须是数组')
  }
  return [...new Set(value.map((item) => {
    if (typeof item !== 'string') {
      throw createApiError(400, 'LABEL_INVALID', '标签包含无效项')
    }
    const label = item.trim()
    if (!label || label.length > 80 || /[\u0000-\u001f]/.test(label)) {
      throw createApiError(400, 'LABEL_INVALID', '标签包含无效项', { maxLength: 80 })
    }
    return label
  }))].slice(0, 20)
}

function asRecord(value: unknown): RulePayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return value as RulePayload
}
