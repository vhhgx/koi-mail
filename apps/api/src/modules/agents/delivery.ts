import type Koa from 'koa'
import { assertOutgoingAttachmentLimits, normalizeAttachmentIds, summarizeOutgoingAttachments } from '../../../../../server/utils/attachments.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { findNewRecipientDomains } from '../../../../../server/utils/recipient-risk.js'
import { runSendBridge } from '../../bridges/send.js'
import { writeAuditLog } from '../../shared/audit.js'
import { createHttpError, getErrorCode, getErrorDetails, getErrorStatus, getUnknownErrorMessage } from '../../shared/errors.js'
import { getSystemSettingsLocal } from '../../shared/settings.js'
import { getOutgoingAttachmentsByIdsLocal } from '../attachments/drafts.js'
import { assertWritableAccount } from '../compose/validation.js'
import { auditAgentSuccessLocal } from './audit.js'
import { markAgentOperationExecutedLocal } from './confirmation.js'
import { normalizeAgentExecutableSendPayload, normalizeAgentMessageInput } from './message-validation.js'
import { serializeAgentOperation } from './operation-service.js'
import {
  buildAgentReplySummary,
  buildAgentSendSummary,
  buildReplySubjectLocal,
  claimOutgoingMessageOperationLocal,
  deserializeMessageReferencesLocal,
  getAgentSendBodyType,
  getConfirmedOutgoingMessageOperationLocal,
  markOutgoingMessageOperationFailedLocal,
} from './outgoing.js'
import { assertAgentAccountPermissionLocal, resolveAgentAccountForActionLocal } from './permissions.js'
import type { AgentIdentity } from './types.js'

type Payload = ReturnType<typeof normalizeAgentExecutableSendPayload>
type AccountResolution = Awaited<ReturnType<typeof resolveAgentAccountForActionLocal>>
type ReplySource = Awaited<ReturnType<typeof loadReplySource>>
type Delivery = {
  ctx: Koa.Context
  agent: AgentIdentity
  channel: 'agent' | 'mcp'
  source?: ReplySource
}

export async function loadReplySource(emailId: string) {
  const source = await prisma.email.findUnique({
    where: { id: emailId },
    select: {
      id: true, accountId: true, messageId: true, referencesJson: true,
      subject: true, fromAddress: true, fromName: true, isDeleted: true,
    },
  })
  if (!source || source.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
  return source
}

function auditAction({ channel, source }: Delivery) {
  if (channel === 'mcp') return source ? 'mcp.reply_message' : 'mcp.send_message'
  return source ? 'agent.reply' : 'agent.send'
}

function messageMetadata(payload: Payload, source?: ReplySource) {
  return {
    ...(source ? { sourceEmailId: source.id, sourceAccountId: source.accountId } : {}),
    to: payload.to,
    subject: payload.subject,
    fromName: payload.fromName ?? null,
    bodyType: getAgentSendBodyType(payload),
    ...summarizeOutgoingAttachments(payload.attachments),
  }
}

export async function sendAgentMessage(delivery: Delivery, args: Record<string, unknown>) {
  const input = normalizeAgentMessageInput(args)
  const account = await resolveAgentAccountForActionLocal(delivery.ctx, delivery.agent, input.accountId, 'canSend')
  const payload = normalizeAgentExecutableSendPayload({ ...input, accountId: account.accountId })
  await assertWritableAccount(account.accountId)
  return submitMessage(delivery, payload, account, args.draftAttachmentIds)
}

export async function replyAgentMessage(
  delivery: Delivery & { source: ReplySource },
  args: Record<string, unknown>,
  accountId: string | null,
  fields: () => { to: string | null, subject: string | null },
) {
  const { ctx, agent, source } = delivery
  const account = await resolveAgentAccountForActionLocal(ctx, agent, accountId, 'canSend')
  await assertWritableAccount(account.accountId)
  const { to, subject } = fields()
  const payload = normalizeAgentExecutableSendPayload({
    ...args,
    accountId: account.accountId,
    to: to ?? source.fromAddress,
    subject: subject ?? buildReplySubjectLocal(source.subject),
    inReplyTo: source.messageId,
    references: [...deserializeMessageReferencesLocal(source.referencesJson), source.messageId].filter((value): value is string => Boolean(value)),
  })
  return submitMessage(delivery, payload, account, args.draftAttachmentIds)
}

async function submitMessage(delivery: Delivery, payload: Payload, accountResolution: AccountResolution, draftAttachmentIds: unknown) {
  const { ctx, agent, source } = delivery
  const uploadedAttachmentIds = normalizeAttachmentIds(draftAttachmentIds ?? [])
  if (uploadedAttachmentIds.length) {
    payload.attachments = [
      ...await getOutgoingAttachmentsByIdsLocal(payload.accountId, uploadedAttachmentIds),
      ...payload.attachments,
    ]
    assertOutgoingAttachmentLimits(payload.attachments)
  }

  const settings = await getSystemSettingsLocal()
  const newRecipientDomains = await findNewRecipientDomains(payload.accountId, payload)
  if (!agent.requireWriteConfirmation && agent.allowWriteWithoutConfirmation && settings.allowAgentAutoExecute && !newRecipientDomains.length) {
    return executeDelivery(delivery, payload, accountResolution)
  }

  const summary = source
    ? buildAgentReplySummary(agent.name, source, payload, newRecipientDomains)
    : buildAgentSendSummary(agent.name, payload, newRecipientDomains)
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: source ? 'reply_message' : 'send_message',
      status: 'pending',
      accountId: payload.accountId,
      targetType: source ? 'email' : 'sentMessage',
      targetId: source?.id,
      payloadJson: JSON.stringify(payload),
      summaryJson: JSON.stringify(summary),
      riskLevel: 'high',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })
  await auditAgentSuccessLocal(ctx, agent, {
    action: auditAction(delivery) + '.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId: payload.accountId,
    metadata: { confirmationStatus: 'pending', ...messageMetadata(payload, source), newRecipientDomains },
  })
  return { ok: false as const, requiresConfirmation: true, operation: serializeAgentOperation(operation), accountResolution }
}

export async function executeConfirmedMessage(delivery: Delivery, operationId: string) {
  const { agent, source } = delivery
  // Only the stored, confirmed payload may be sent on a retry.
  const { operation, payload } = await getConfirmedOutgoingMessageOperationLocal(
    operationId, agent, source ? 'reply_message' : 'send_message', { targetId: source?.id },
  )
  await assertWritableAccount(payload.accountId)
  const app = await prisma.agentApp.findUnique({ where: { id: agent.id }, select: { status: true } })
  if (app?.status !== 'active') throw createHttpError(401, 'Agent 应用已停用', 'AGENT_DISABLED')
  await assertAgentAccountPermissionLocal(delivery.ctx, agent, payload.accountId, 'canSend')
  await claimOutgoingMessageOperationLocal(operation)
  return executeDelivery(delivery, payload, { accountId: payload.accountId, inferred: true, reason: 'confirmed_operation' }, operationId)
}

async function executeDelivery(delivery: Delivery, payload: Payload, accountResolution: AccountResolution, operationId?: string) {
  const { ctx, agent, source, channel } = delivery
  const targetType = operationId ? 'agentOperation' : source ? 'email' : 'sentMessage'
  const metadata = {
    confirmationStatus: operationId ? 'confirmed' : 'not_required',
    ...messageMetadata(payload, source),
  }
  let bridgeCompleted = false
  try {
    const result = await runSendBridge({ ...payload, senderUserId: agent.createdByUserId, senderAgentAppId: agent.id })
    bridgeCompleted = true
    if (operationId) await markAgentOperationExecutedLocal(operationId)
    const messageId = result.messageId
    if (result.partial) {
      // The operation is consumed. Replaying its confirmed payload would duplicate delivery.
      await writeAuditLog(ctx, {
        actorType: 'agent', actorId: agent.id, actorEmail: agent.name,
        action: auditAction(delivery) + '.partial', status: 'partial',
        targetType, targetId: operationId ?? source?.id ?? result.sentMessageId,
        accountId: payload.accountId, errorSummary: result.warning,
        metadata: { ...metadata, credentialId: agent.credentialId, sendResult: result },
      })
      return {
        ok: false as const, partial: true as const, retryable: false, warning: result.warning,
        result, ...(operationId ? { operationId } : {}), accountResolution,
      }
    }
    await auditAgentSuccessLocal(ctx, agent, {
      action: auditAction(delivery) + '.success',
      targetType,
      targetId: operationId ?? (channel === 'agent' && source ? source.id : messageId),
      accountId: payload.accountId,
      metadata: { ...metadata, sendResult: result },
    })
    return { ok: true as const, result, ...(operationId ? { operationId } : {}), accountResolution }
  } catch (error) {
    const errorSummary = getUnknownErrorMessage(error)
    let failure = error
    if (operationId) {
      // A persistence or audit failure after SMTP acceptance must not undo delivery.
      if (!bridgeCompleted) await markOutgoingMessageOperationFailedLocal(operationId, errorSummary)
      const details = getErrorDetails(error)
      failure = createHttpError(getErrorStatus(error), errorSummary, getErrorCode(error), {
        ...(details && typeof details === 'object' ? details : {}),
        operationId, retryable: false,
      })
      // MCP reports confirmed-operation failures through its tool error handler.
      if (channel === 'mcp') throw failure
    }
    await writeAuditLog(ctx, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: auditAction(delivery) + '.failure',
      targetType: operationId || source || channel === 'mcp' ? targetType : undefined,
      targetId: operationId ?? source?.id,
      accountId: payload.accountId,
      status: 'failure',
      errorSummary,
      metadata: { agentAppId: agent.id, credentialId: agent.credentialId, ...metadata },
    })
    throw failure
  }
}
