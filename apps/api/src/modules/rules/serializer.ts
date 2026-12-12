import { deserializeStringArray } from '../../shared/request.js'

export function serializeRule(rule: {
  id: string
  userId: string
  name: string
  status: string
  fromContains: string | null
  toContains: string | null
  subjectContains: string | null
  hasAttachment: boolean | null
  addLabelsJson: string
  archive: boolean
  markRead: boolean
  flag: boolean
  assignToAgentAccountId: string | null
  executions?: Array<{ id: string }>
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: rule.id,
    userId: rule.userId,
    name: rule.name,
    status: rule.status,
    fromContains: rule.fromContains,
    toContains: rule.toContains,
    subjectContains: rule.subjectContains,
    hasAttachment: rule.hasAttachment,
    addLabels: deserializeStringArray(rule.addLabelsJson),
    archive: rule.archive,
    markRead: rule.markRead,
    flag: rule.flag,
    assignToAgentAccountId: rule.assignToAgentAccountId,
    executionCount: rule.executions?.length,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  }
}

export function serializeRuleExecution(execution: {
  id: string
  ruleId: string
  emailId: string
  accountId: string
  actionsJson: string
  matchedAt: Date
  rule?: { name: string } | null
  email?: { subject: string, fromAddress: string } | null
}) {
  return {
    id: execution.id,
    ruleId: execution.ruleId,
    ruleName: execution.rule?.name,
    emailId: execution.emailId,
    emailSubject: execution.email?.subject,
    emailFromAddress: execution.email?.fromAddress,
    accountId: execution.accountId,
    actions: deserializeStringArray(execution.actionsJson),
    matchedAt: execution.matchedAt,
  }
}
