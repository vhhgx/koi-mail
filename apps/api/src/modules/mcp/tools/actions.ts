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
import { createHttpError, isPrismaNotFound } from '../../../shared/errors.js'
import { labelsForMailboxFolder } from '../../emails/folder-labels.js'
import { mapEmailRecord } from '../../emails/serializer.js'
import { markAgentOperationExecutedLocal } from '../../agents/confirmation.js'
import { normalizeAgentEmailUpdatePayload } from '../../agents/message-validation.js'
import { normalizeMcpOptionalString } from '../arguments.js'
import { normalizeRequiredString } from '../../compose/fields.js'
import { prisma } from '../../../../../../server/utils/prisma.js'
import { type AgentIdentity } from '../../agents/types.js'

export async function mcpMarkMessage(ctx: Koa.Context, agent: AgentIdentity, toolName: string, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canWrite')
  const body = toolName === 'archive_message'
    ? { folder: 'Archive' }
    : normalizeAgentEmailUpdatePayload(args)
  if (body.isDeleted === true) return mcpDeleteMessage(ctx, agent, args)
  const existing = await prisma.email.findUnique({ where: { id }, select: { folder: true } })
  if (!existing) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

  const remotePayload = {
    ...(typeof body.isRead === 'boolean' ? { isRead: body.isRead } : {}),
    ...(typeof body.isFlagged === 'boolean' ? { isFlagged: body.isFlagged } : {}),
    ...(body.isDeleted === false ? { isDeleted: false } : {}),
    ...(body.folder ? { folder: body.folder, sourceFolder: existing.folder } : {}),
  }
  const updated = await prisma.email.update({
    where: { id },
    data: {
      ...(typeof body.isRead === 'boolean' ? { isRead: body.isRead } : {}),
      ...(typeof body.isRead === 'boolean' && body.isRead ? { isNew: false } : {}),
      ...(typeof body.isNew === 'boolean' ? { isNew: body.isNew } : {}),
      ...(typeof body.isFlagged === 'boolean' ? { isFlagged: body.isFlagged } : {}),
      ...(body.isDeleted === false ? { isDeleted: false } : {}),
      ...(body.folder ? { folder: body.folder, labelsJson: JSON.stringify(labelsForMailboxFolder(body.folder)) } : {}),
      ...(Array.isArray(body.labels) ? { labelsJson: JSON.stringify(body.labels) } : {}),
    },
  })
  const remoteSync = Object.keys(remotePayload).length > 0
    ? { ok: true, skipped: true, reason: 'koa-local-update' }
    : { ok: true, skipped: true, reason: 'no-remote-state-change' }

  await auditAgentSuccessLocal(ctx, agent, {
    action: toolName === 'archive_message' ? 'mcp.archive_message' : 'mcp.mark_message',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { remoteSync },
  })

  return { message: mapEmailRecord(updated), remoteSync }
}

export async function mcpDeleteMessage(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canDelete')
  const existing = await prisma.email.findUnique({
    where: { id },
    select: { id: true, accountId: true, subject: true, fromAddress: true, isDeleted: true },
  })
  if (!existing || existing.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

  const operationId = normalizeMcpOptionalString(args.operationId, 120)
  const confirmed = await assertConfirmedAgentDeleteMessageLocal(operationId, agent, existing)
  if (!confirmed) {
    const operation = await createAgentDeleteMessageOperationLocal(ctx, agent, existing)
    return buildMcpConfirmationRequiredResponse(ctx, operation)
  }

  const updated = await prisma.email.update({
    where: { id, accountId, isDeleted: false },
    data: { isDeleted: true, isNew: false },
  }).catch((error: unknown) => {
    if (isPrismaNotFound(error)) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    throw error
  })
  const remoteSync = { ok: true, skipped: true, reason: 'koa-local-update' }
  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.delete_message',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { remoteSync },
  })
  return { message: mapEmailRecord(updated), remoteSync }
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
