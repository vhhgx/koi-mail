import type Koa from 'koa'
import {
  applyBatchEmailOperationLocal,
  normalizeBatchEmailAction,
  normalizeBatchEmailIds,
} from '../../emails/batch-actions.js'
import {
  assertConfirmedAgentBatchMessagesLocal,
  assertConfirmedAgentDeleteMessageLocal,
  createAgentBatchMessagesOperationLocal,
  createAgentDeleteMessageOperationLocal,
  loadAgentBatchEmailsLocal,
} from '../../agents/message-confirmation.js'
import { assertAgentAccountPermissionLocal, requireAgentEmailPermissionForAgent } from '../../agents/permissions.js'
import { auditAgentSuccessLocal } from '../../agents/audit.js'
import { buildMcpConfirmationRequiredResponse } from '../confirmation.js'
import { createHttpError } from '../../../shared/errors.js'
import { deleteConfirmedAgentMessage, updateAgentMessageState } from '../../agents/messages.js'
import { deserializeStringArray } from '../../../shared/request.js'
import { markAgentOperationExecutedLocal } from '../../agents/confirmation.js'
import { normalizeAgentEmailUpdatePayload } from '../../agents/message-validation.js'
import { normalizeMcpOptionalString } from '../arguments.js'
import { normalizeRequiredString } from '../../compose/fields.js'
import { prisma } from '../../../../../../server/utils/prisma.js'
import { type AgentIdentity } from '../../agents/types.js'

// Write and delete permissions are independent of read access.
const messageStateSelect = {
  id: true,
  folder: true,
  isRead: true,
  isNew: true,
  isFlagged: true,
  isDeleted: true,
  labelsJson: true,
} as const

async function readMessageState(id: string, accountId: string) {
  const email = await prisma.email.findUnique({ where: { id, accountId }, select: messageStateSelect })
  if (!email) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
  return {
    id: email.id,
    folder: email.folder,
    isRead: email.isRead,
    isNew: email.isNew,
    isFlagged: email.isFlagged,
    isDeleted: email.isDeleted,
    labels: deserializeStringArray(email.labelsJson),
  }
}

export async function mcpMarkMessage(ctx: Koa.Context, agent: AgentIdentity, toolName: string, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canWrite')
  const body = toolName === 'archive_message'
    ? { folder: 'Archive' }
    : normalizeAgentEmailUpdatePayload(args)
  if (body.isDeleted === true) return mcpDeleteMessage(ctx, agent, args)
  const remoteSync = await updateAgentMessageState(id, accountId, body)

  await auditAgentSuccessLocal(ctx, agent, {
    action: toolName === 'archive_message' ? 'mcp.archive_message' : 'mcp.mark_message',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { remoteSync },
  })

  return { ok: remoteSync.ok, message: await readMessageState(id, accountId), remoteSync }
}

export async function mcpDeleteMessage(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canDelete')
  const existing = await prisma.email.findUnique({
    where: { id },
    select: { id: true, accountId: true, subject: true, fromAddress: true, folder: true, isDeleted: true },
  })
  if (!existing || existing.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

  const operationId = normalizeMcpOptionalString(args.operationId, 120)
  const confirmed = await assertConfirmedAgentDeleteMessageLocal(operationId, agent, existing)
  if (!confirmed) {
    const operation = await createAgentDeleteMessageOperationLocal(ctx, agent, existing)
    return buildMcpConfirmationRequiredResponse(ctx, operation)
  }

  const remoteSync = await deleteConfirmedAgentMessage(id, accountId, existing.folder)
  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.delete_message',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { remoteSync },
  })
  return { ok: remoteSync.ok, message: await readMessageState(id, accountId), remoteSync }
}

export async function mcpBatchMessages(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const ids = normalizeBatchEmailIds(args.ids)
  const action = normalizeBatchEmailAction(args.action)
  const operationId = normalizeMcpOptionalString(args.operationId, 120)
  const { accountId, emails } = await loadAgentBatchEmailsLocal(ids)

  await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canWrite')
  if (action === 'delete') await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canDelete')

  const confirmed = await assertConfirmedAgentBatchMessagesLocal(operationId, agent, accountId, ids, action)
  if (!confirmed) {
    const operation = await createAgentBatchMessagesOperationLocal(ctx, agent, accountId, emails, action)
    return buildMcpConfirmationRequiredResponse(ctx, operation)
  }

  const response = await applyBatchEmailOperationLocal(ids, action)
  await markAgentOperationExecutedLocal(operationId)
  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.batch_messages',
    targetType: 'email',
    accountId,
    metadata: {
      action,
      requestedCount: ids.length,
      successCount: response.successCount,
      failureCount: response.failureCount,
    },
  })
  return response
}
