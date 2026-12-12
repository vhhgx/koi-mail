import {
  asRecord,
  normalizeActiveStatus,
  normalizeLooseBoolean,
  normalizeNullableId,
  normalizeOptionalLooseBoolean,
  normalizeOptionalPlainText,
  normalizeRequiredPlainText,
} from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

export function normalizeRulePayload(input: unknown) {
  const body = asRecord(input)
  const rule = {
    name: normalizeRequiredPlainText(body.name, '规则名称', 80),
    status: normalizeActiveStatus(body.status),
    fromContains: normalizeOptionalPlainText(body.fromContains, '发件人条件', 120),
    toContains: normalizeOptionalPlainText(body.toContains, '收件人条件', 120),
    subjectContains: normalizeOptionalPlainText(body.subjectContains, '主题条件', 120),
    hasAttachment: normalizeOptionalLooseBoolean(body.hasAttachment, 'RULE_HAS_ATTACHMENT_INVALID', '附件条件格式不正确'),
    addLabels: normalizeRuleLabels(body.addLabels),
    archive: normalizeLooseBoolean(body.archive),
    markRead: normalizeLooseBoolean(body.markRead),
    flag: normalizeLooseBoolean(body.flag),
    assignToAgentAccountId: normalizeNullableId(body.assignToAgentAccountId, '专属 Agent 邮箱', 80),
  }

  if (!rule.fromContains && !rule.toContains && !rule.subjectContains && typeof rule.hasAttachment !== 'boolean') {
    throw createHttpError(400, '至少需要设置一个规则条件', 'RULE_CONDITION_REQUIRED')
  }
  if (!rule.addLabels.length && !rule.archive && !rule.markRead && !rule.flag && !rule.assignToAgentAccountId) {
    throw createHttpError(400, '至少需要设置一个规则动作', 'RULE_ACTION_REQUIRED')
  }

  return rule
}

function normalizeRuleLabels(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return []
  if (!Array.isArray(value)) {
    throw createHttpError(400, '标签必须是数组', 'LABELS_INVALID')
  }
  return [...new Set(value.map((item) => {
    if (typeof item !== 'string') {
      throw createHttpError(400, '标签包含无效项', 'LABEL_INVALID')
    }
    const label = item.trim()
    if (!label || label.length > 80 || /[\u0000-\u001f]/.test(label)) {
      throw createHttpError(400, '标签包含无效项', 'LABEL_INVALID', { maxLength: 80 })
    }
    return label
  }))].slice(0, 20)
}
