import { asRecord, deserializeStringArray, normalizeOptionalPlainText, parseJsonObject } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

const TICKET_STATUSES = new Set(['open', 'in_progress', 'waiting', 'closed'])

export function normalizeTicketPayload(input: unknown) {
  const body = asRecord(input)
  const status = normalizeTicketStatus(body.status)
  const closedReason = normalizeOptionalPlainText(body.closedReason, 'closedReason', 500)
  if (status === 'closed' && !closedReason) {
    throw createHttpError(400, '关闭工单时需要填写关闭原因', 'TICKET_CLOSED_REASON_REQUIRED')
  }
  return {
    status,
    assignee: normalizeOptionalPlainText(body.assignee, 'assignee', 120),
    note: normalizeOptionalPlainText(body.note, 'note', 4000),
    closedReason,
    slaAt: normalizeOptionalDate(body.slaAt),
  }
}

export function normalizeBatchTicketPayload(input: unknown) {
  const body = asRecord(input)
  const status = normalizeTicketStatus(body.status)
  const closedReason = normalizeOptionalPlainText(body.closedReason, 'closedReason', 500)
  if (status === 'closed' && !closedReason) {
    throw createHttpError(400, '批量关闭时需要填写关闭原因', 'TICKET_CLOSED_REASON_REQUIRED')
  }
  return {
    status,
    assignee: typeof body.assignee === 'undefined' ? undefined : normalizeOptionalPlainText(body.assignee, 'assignee', 120),
    closedReason,
    slaAt: typeof body.slaAt === 'undefined' ? undefined : normalizeOptionalDate(body.slaAt),
  }
}

function normalizeTicketStatus(value: unknown) {
  if (typeof value !== 'string' || !TICKET_STATUSES.has(value)) {
    throw createHttpError(400, '工单状态不正确', 'TICKET_STATUS_INVALID')
  }
  return value as 'open' | 'in_progress' | 'waiting' | 'closed'
}

function normalizeOptionalDate(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return null
  if (typeof value !== 'string') {
    throw createHttpError(400, 'slaAt 不正确', 'FIELD_INVALID')
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    throw createHttpError(400, 'slaAt 不正确', 'FIELD_INVALID')
  }
  return date
}

export function assertTicketEmail(email: { labelsJson: string | null, assignmentSourceEmailId?: string | null, account: { isAgentDedicated: boolean } }) {
  const labels = deserializeStringArray(email.labelsJson)
  const isAssignedCopy = Boolean(email.assignmentSourceEmailId) || labels.includes('Agent Assigned') || labels.some((label) => label.startsWith('assigned-source:'))
  if (!email.account.isAgentDedicated && !isAssignedCopy) {
    throw createHttpError(400, '只有专属 Agent 邮箱或已分派邮件可以更新处理状态', 'AGENT_TICKET_EMAIL_REQUIRED')
  }
}

export function ticketSnapshot(email: {
  agentTicketStatus: string | null
  agentTicketAssignee: string | null
  agentTicketNote: string | null
  agentTicketClosedReason: string | null
  agentTicketSlaAt: Date | null
}) {
  return {
    status: email.agentTicketStatus,
    assignee: email.agentTicketAssignee,
    hasNote: Boolean(email.agentTicketNote),
    hasClosedReason: Boolean(email.agentTicketClosedReason),
    slaAt: email.agentTicketSlaAt?.toISOString() ?? null,
  }
}

export function metadataContainsEmailId(value: string, emailId: string) {
  const metadata = parseJsonObject(value)
  return Array.isArray(metadata.emailIds) && metadata.emailIds.includes(emailId)
}

export function normalizeTicketSnapshot(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  return {
    status: typeof record.status === 'string' ? record.status : null,
    assignee: typeof record.assignee === 'string' ? record.assignee : null,
    hasNote: typeof record.hasNote === 'boolean' ? record.hasNote : null,
    hasClosedReason: typeof record.hasClosedReason === 'boolean' ? record.hasClosedReason : null,
    slaAt: typeof record.slaAt === 'string' ? record.slaAt : null,
  }
}

export function numberOrNull(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
