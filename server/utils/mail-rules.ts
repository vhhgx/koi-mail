import { mailboxActorIds } from './auth.js'
import type { Email, MailRule } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { prisma } from './prisma.js'

type RuleEmail = Pick<Email,
  | 'id'
  | 'accountId'
  | 'messageId'
  | 'inReplyTo'
  | 'referencesJson'
  | 'fromAddress'
  | 'fromName'
  | 'to'
  | 'cc'
  | 'subject'
  | 'date'
  | 'hasAttachment'
  | 'attachmentsJson'
  | 'remoteImagesJson'
  | 'cidImagesJson'
  | 'labelsJson'
  | 'folder'
  | 'isRead'
  | 'isFlagged'
  | 'snippet'
  | 'bodyText'
  | 'bodyHtml'
  | 'assignmentSourceEmailId'
>

export function serializeRule(rule: MailRule & { executions?: Array<{ id: string }> }) {
  return {
    id: rule.id,
    userId: rule.userId,
    name: rule.name,
    status: rule.status,
    fromContains: rule.fromContains,
    toContains: rule.toContains,
    subjectContains: rule.subjectContains,
    hasAttachment: rule.hasAttachment,
    addLabels: deserializeLabels(rule.addLabelsJson),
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
    actions: deserializeLabels(execution.actionsJson),
    matchedAt: execution.matchedAt,
  }
}

export async function applyRulesForEmail(emailId: string, userId?: string) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: ruleEmailSelect,
  })
  if (!email) return { applied: 0 }

  const allowed = await mailboxActorIds(email.accountId, 'canWrite')
  if (!allowed.length || (userId && !allowed.includes(userId))) return { applied: 0 }
  const rules = await prisma.mailRule.findMany({
    where: {
      status: 'active',
      userId: userId ?? { in: allowed },
    },
    orderBy: { createdAt: 'asc' },
  })

  let applied = 0
  for (const rule of rules) {
    if (!matchesRule(rule, email)) continue
    const result = await applyRule(rule, email)
    if (result.applied) applied += 1
  }

  return { applied }
}

export async function applyRulesForMailbox(userId: string, accountIds: string[]) {
  if (!accountIds.length) return { scanned: 0, applied: 0 }

  const emails = await prisma.email.findMany({
    where: {
      accountId: { in: accountIds },
      isDeleted: false,
    },
    orderBy: { date: 'desc' },
    take: 500,
    select: ruleEmailSelect,
  })
  const rules = await prisma.mailRule.findMany({
    where: { userId, status: 'active' },
    orderBy: { createdAt: 'asc' },
  })

  let applied = 0
  for (const email of emails) {
    for (const rule of rules) {
      if (!matchesRule(rule, email)) continue
      const result = await applyRule(rule, email)
      if (result.applied) applied += 1
    }
  }

  return { scanned: emails.length, applied }
}

async function applyRule(rule: MailRule, email: RuleEmail) {
  const existing = await prisma.mailRuleExecution.findUnique({
    where: { ruleId_emailId: { ruleId: rule.id, emailId: email.id } },
    select: { id: true },
  })
  if (existing) return { applied: false }

  if (rule.assignToAgentAccountId && !(await mailboxActorIds(rule.assignToAgentAccountId, 'canWrite')).includes(rule.userId)) {
    return { applied: false }
  }
  const currentLabels = deserializeLabels(email.labelsJson)
  const addLabels = deserializeLabels(rule.addLabelsJson)
  const nextLabels = [...new Set([...currentLabels, ...addLabels])]
  const actions = [
    ...addLabels.map((label) => `添加标签：${label}`),
    ...(rule.archive ? ['归档'] : []),
    ...(rule.markRead ? ['标记已读'] : []),
    ...(rule.flag ? ['星标'] : []),
  ]
  const assigned = rule.assignToAgentAccountId
    ? await assignEmailToDedicatedAgentMailbox(email, rule.assignToAgentAccountId)
    : null
  if (assigned?.ok) {
    actions.push(assigned.skipped ? `已存在专属邮箱副本：${assigned.targetAccountEmail}` : `分派到专属 Agent 邮箱：${assigned.targetAccountEmail}`)
  } else if (assigned) {
    actions.push(`分派失败：${assigned.error}`)
  }

  await prisma.email.update({
    where: { id: email.id },
    data: {
      ...(addLabels.length ? { labelsJson: JSON.stringify(nextLabels) } : {}),
      ...(rule.archive ? { folder: 'Archive', isNew: false } : {}),
      ...(rule.markRead ? { isRead: true, isNew: false } : {}),
      ...(rule.flag ? { isFlagged: true } : {}),
    },
  })

  await prisma.mailRuleExecution.create({
    data: {
      ruleId: rule.id,
      emailId: email.id,
      accountId: email.accountId,
      actionsJson: JSON.stringify(actions),
    },
  }).catch((error) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null
    throw error
  })

  return { applied: true }
}

async function assignEmailToDedicatedAgentMailbox(email: RuleEmail, targetAccountId: string) {
  const currentLabels = deserializeLabels(email.labelsJson)
  if (email.accountId === targetAccountId || email.assignmentSourceEmailId) {
    return { ok: true, skipped: true, assignedEmailId: email.id, targetAccountEmail: '当前专属邮箱' }
  }

  const target = await prisma.account.findUnique({
    where: { id: targetAccountId },
    select: { id: true, email: true, isAgentDedicated: true },
  })
  if (!target?.isAgentDedicated) {
    return { ok: false, error: '目标邮箱不是 Agent 专属邮箱' }
  }

  const existingAssignment = await prisma.email.findFirst({
    where: {
      accountId: target.id,
      folder: 'INBOX',
      assignmentSourceEmailId: email.id,
    },
    select: { id: true },
  })
  if (existingAssignment) {
    return { ok: true, skipped: true, assignedEmailId: existingAssignment.id, targetAccountEmail: target.email }
  }

  const maxUid = await prisma.email.aggregate({
    where: { accountId: target.id, folder: 'INBOX' },
    _max: { uid: true },
  })
  const labels = [...new Set([
    ...currentLabels,
    'Agent Assigned',
    `assigned-source:${email.id}`,
    `assigned-from:${email.accountId}`,
  ])]

  const assigned = await prisma.email.create({
    data: {
      accountId: target.id,
      messageId: email.messageId,
      inReplyTo: email.inReplyTo,
      referencesJson: email.referencesJson,
      uid: (maxUid._max.uid ?? 0) + 1,
      folder: 'INBOX',
      subject: email.subject,
      fromName: email.fromName,
      fromAddress: email.fromAddress,
      to: email.to,
      cc: email.cc,
      date: email.date,
      isRead: email.isRead,
      isNew: true,
      isFlagged: email.isFlagged,
      isDeleted: false,
      labelsJson: JSON.stringify(labels),
      hasAttachment: email.hasAttachment,
      attachmentsJson: email.attachmentsJson,
      remoteImagesJson: email.remoteImagesJson,
      cidImagesJson: email.cidImagesJson,
      snippet: email.snippet,
      bodyText: email.bodyText,
      bodyHtml: email.bodyHtml,
      agentTicketStatus: 'open',
      assignmentSourceEmailId: email.id,
    },
  })

  return { ok: true, assignedEmailId: assigned.id, targetAccountEmail: target.email }
}

function matchesRule(rule: MailRule, email: RuleEmail) {
  if (rule.assignToAgentAccountId && email.assignmentSourceEmailId) return false
  if (rule.fromContains && !contains(`${email.fromName ?? ''} ${email.fromAddress}`, rule.fromContains)) return false
  if (rule.toContains && !contains(email.to, rule.toContains)) return false
  if (rule.subjectContains && !contains(email.subject, rule.subjectContains)) return false
  if (typeof rule.hasAttachment === 'boolean' && email.hasAttachment !== rule.hasAttachment) return false
  return true
}

function contains(value: string, query: string) {
  return value.toLowerCase().includes(query.toLowerCase())
}

function deserializeLabels(value: string | null | undefined) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

const ruleEmailSelect = {
  id: true,
  accountId: true,
  messageId: true,
  inReplyTo: true,
  referencesJson: true,
  fromAddress: true,
  fromName: true,
  to: true,
  cc: true,
  subject: true,
  date: true,
  hasAttachment: true,
  attachmentsJson: true,
  remoteImagesJson: true,
  cidImagesJson: true,
  labelsJson: true,
  folder: true,
  isRead: true,
  isFlagged: true,
  snippet: true,
  bodyText: true,
  bodyHtml: true,
  assignmentSourceEmailId: true,
} satisfies Prisma.EmailSelect
