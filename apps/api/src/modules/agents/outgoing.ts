import { createHttpError } from '../../shared/errors.js'
import { normalizeAgentExecutableSendPayload } from './message-validation.js'
import { parseJsonObject } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { summarizeOutgoingAttachments } from '../../../../../server/utils/attachments.js'
import { type AgentIdentity } from './types.js'

export async function getConfirmedOutgoingMessageOperationLocal(operationId: string | null | undefined, agent: Pick<AgentIdentity, 'id'>, type: 'send_message' | 'reply_message', options: { accountId?: string | null, targetId?: string | null } = {}) {
  if (!operationId) throw createHttpError(400, '发信操作尚未确认，请等待用户确认后带 operationId 重试', 'AGENT_SEND_NOT_CONFIRMED', { reason: 'not_confirmed', retryable: true })
  const operation = await prisma.agentOperation.findUnique({ where: { id: operationId } })
  if (!operation || operation.agentAppId !== agent.id || operation.type !== type) {
    throw createHttpError(403, '发信确认操作不匹配', 'AGENT_SEND_CONFIRMATION_MISMATCH')
  }
  const payload = normalizeAgentExecutableSendPayload(parseJsonObject(operation.payloadJson))
  if ((options.accountId && operation.accountId !== options.accountId) || (options.targetId && operation.targetId !== options.targetId) || operation.accountId !== payload.accountId) {
    throw createHttpError(403, '发信确认操作不匹配', 'AGENT_SEND_CONFIRMATION_MISMATCH')
  }
  if (operation.executedAt || ['executing', 'executed', 'failed'].includes(operation.status)) {
    throw outgoingOperationConsumed(operation.status)
  }
  if (operation.status !== 'pending' && operation.status !== 'confirmed') throw createOutgoingConfirmationStatusErrorLocal(operation.status)
  const now = new Date()
  if (operation.expiresAt && operation.expiresAt <= now) {
    const expired = await prisma.agentOperation.updateMany({
      where: { id: operation.id, status: operation.status, executedAt: null, expiresAt: { lte: now } },
      data: { status: 'expired' },
    })
    if (!expired.count) throw outgoingOperationConsumed()
    throw createOutgoingConfirmationStatusErrorLocal('expired')
  }
  if (operation.status !== 'confirmed') throw createOutgoingConfirmationStatusErrorLocal(operation.status)
  return { operation, payload }
}

type OutgoingOperation = Awaited<ReturnType<typeof getConfirmedOutgoingMessageOperationLocal>>['operation']

export async function claimOutgoingMessageOperationLocal(operation: OutgoingOperation) {
  const now = new Date()
  // Keep executedAt set even if a stale confirmation writes 'confirmed' again.
  const { count } = await prisma.agentOperation.updateMany({
    where: {
      id: operation.id, agentAppId: operation.agentAppId, type: operation.type,
      accountId: operation.accountId, targetId: operation.targetId, payloadJson: operation.payloadJson,
      status: 'confirmed', executedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    data: { status: 'executing', executedAt: now },
  })
  if (count !== 1) throw outgoingOperationConsumed()
}

function outgoingOperationConsumed(operationStatus?: string) {
  return createHttpError(409, '发信确认单已使用或状态已变更，请核对投递结果，勿自动重发', 'AGENT_SEND_CONFIRMATION_CONFLICT', {
    operationStatus, reason: 'confirmation_conflict', retryable: false,
  })
}

function createOutgoingConfirmationStatusErrorLocal(status: string) {
  if (status === 'cancelled') {
    return createHttpError(409, '用户已拒绝发信确认，邮件未发送；请重新发起请求或调整操作范围', 'AGENT_SEND_CONFIRMATION_CANCELLED', { operationStatus: status, reason: 'user_cancelled', retryable: false })
  }
  if (status === 'expired') {
    return createHttpError(410, '发信确认已过期，邮件未发送；请重新发起发信请求', 'AGENT_SEND_CONFIRMATION_EXPIRED', { operationStatus: status, reason: 'expired', retryable: true })
  }
  return createHttpError(400, '发信操作尚未确认，请等待用户确认后带 operationId 重试', 'AGENT_SEND_NOT_CONFIRMED', { operationStatus: status, reason: 'not_confirmed', retryable: true })
}

export async function markOutgoingMessageOperationFailedLocal(operationId: string | null | undefined, errorSummary: string) {
  if (!operationId) return
  await prisma.agentOperation.updateMany({
    where: { id: operationId, status: 'executing' },
    data: { status: 'failed', errorSummary },
  }).catch(() => undefined)
}

export function buildAgentSendSummary(agentName: string, payload: ReturnType<typeof normalizeAgentExecutableSendPayload>, newRecipientDomains: string[] = []) {
  return {
    agentName,
    accountId: payload.accountId,
    to: payload.to,
    cc: payload.cc ?? null,
    bcc: payload.bcc ?? null,
    subject: payload.subject,
    fromName: payload.fromName ?? null,
    bodyPreview: (payload.bodyText ?? payload.bodyHtml ?? '').slice(0, 500),
    bodyType: getAgentSendBodyType(payload),
    ...summarizeOutgoingAttachments(payload.attachments),
    risks: [
      'Agent 发信会代表该邮箱对外发送邮件，请确认收件人、主题和正文。',
      ...(newRecipientDomains.length ? [`首次向新域名发信：${newRecipientDomains.join('、')}`] : []),
      ...(payload.attachments.length ? ['邮件包含附件，请确认附件名称、类型和大小符合预期。'] : []),
    ],
  }
}

export function buildAgentReplySummary(agentName: string, source: { id: string, fromAddress: string, fromName: string | null, subject: string }, payload: ReturnType<typeof normalizeAgentExecutableSendPayload>, newRecipientDomains: string[] = []) {
  return {
    agentName,
    sourceEmailId: source.id,
    sourceFrom: source.fromName ? `${source.fromName} <${source.fromAddress}>` : source.fromAddress,
    sourceSubject: source.subject,
    accountId: payload.accountId,
    to: payload.to,
    cc: payload.cc ?? null,
    bcc: payload.bcc ?? null,
    subject: payload.subject,
    fromName: payload.fromName ?? null,
    bodyPreview: (payload.bodyText ?? payload.bodyHtml ?? '').slice(0, 500),
    bodyType: getAgentSendBodyType(payload),
    ...summarizeOutgoingAttachments(payload.attachments),
    risks: [
      'Agent 回复会代表该邮箱对外发送邮件，请确认上下文、收件人和正文。',
      ...(newRecipientDomains.length ? [`首次向新域名发信：${newRecipientDomains.join('、')}`] : []),
      ...(payload.attachments.length ? ['回复包含附件，请确认附件名称、类型和大小符合预期。'] : []),
    ],
  }
}

export function getAgentSendBodyType(payload: ReturnType<typeof normalizeAgentExecutableSendPayload>) {
  if (payload.bodyText && payload.bodyHtml) return 'plain_and_html'
  if (payload.bodyHtml) return 'html'
  if (payload.bodyText) return 'plain'
  return 'attachment_only'
}

export function buildReplySubjectLocal(subject: string) {
  return subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`
}

export function deserializeMessageReferencesLocal(value: string | null | undefined) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}
