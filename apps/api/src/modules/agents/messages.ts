import type Router from '@koa/router'
import type Koa from 'koa'
import {
  applyBatchEmailOperationLocal,
  normalizeBatchEmailAction,
  normalizeBatchEmailIds,
} from '../emails/batch-actions.js'
import {
  asRecord,
  deserializeStringArray,
  normalizeOptionalId,
  normalizeOptionalQueryString,
  normalizeQueryBoolean,
} from '../../shared/request.js'
import {
  assertAgentAccountPermissionLocal,
  getAgentDefaultScopedAccountIdsLocal,
  requireAgentAccountPermission,
  requireAgentEmailPermission,
} from './permissions.js'
import {
  assertConfirmedAgentBatchMessagesLocal,
  assertConfirmedAgentDeleteMessageLocal,
  createAgentBatchMessagesOperationLocal,
  createAgentDeleteMessageOperationLocal,
  loadAgentBatchEmailsLocal,
} from './message-confirmation.js'
import { assertWritableAccount } from '../compose/validation.js'
import { auditAgentSuccessLocal } from './audit.js'
import { createHttpError, getUnknownErrorMessage, isPrismaNotFound } from '../../shared/errors.js'
import { createUploadedDraftAttachmentLocal } from '../attachments/drafts.js'
import { mapAttachmentRecord } from '../attachments/serializer.js'
import { mapEmailRecord } from '../emails/serializer.js'
import { markAgentOperationExecutedLocal } from './confirmation.js'
import { normalizeAgentEmailUpdatePayload } from './message-validation.js'
import { normalizeAgentTake } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAgent } from './auth.js'
import { syncRemoteEmailState } from '../../../../../server/utils/real-mail.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAgentsMessages(router: Router) {
  router.get('/api/agent/messages', async (ctx) => {
    const agent = await requireAgent(ctx)
    const take = normalizeAgentTake(ctx.query.take)
    const accountId = normalizeOptionalQueryString(ctx.query.accountId, 80)
    const search = normalizeOptionalQueryString(ctx.query.search, 120)
    const folder = normalizeOptionalQueryString(ctx.query.folder, 255)
    const unread = normalizeQueryBoolean(ctx.query.unread)
    const hasAttachment = normalizeQueryBoolean(ctx.query.hasAttachment)
    const scopedAccounts = accountId
      ? { accountIds: [accountId], defaultScoped: false }
      : await getAgentDefaultScopedAccountIdsLocal(agent.id, 'canRead')

    if (accountId) {
      await requireAgentAccountPermission(ctx, accountId, 'canRead')
    }
    if (!scopedAccounts.accountIds.length) {
      throw createHttpError(403, 'Agent 没有可读取的邮箱权限', 'AGENT_MAILBOX_PERMISSION_REQUIRED', {
        permission: 'canRead',
        defaultScoped: scopedAccounts.defaultScoped,
      })
    }

    const filters: Array<Record<string, unknown>> = []
    if (search) {
      filters.push({
        OR: [
          { subject: { contains: search } },
          { fromName: { contains: search } },
          { fromAddress: { contains: search } },
          { to: { contains: search } },
          { cc: { contains: search } },
          { snippet: { contains: search } },
        ],
      })
    }

    const messages = await prisma.email.findMany({
      where: {
        accountId: { in: scopedAccounts.accountIds },
        isDeleted: false,
        ...(folder ? { folder } : {}),
        ...(typeof unread === 'boolean' ? { isRead: !unread } : {}),
        ...(typeof hasAttachment === 'boolean' ? { hasAttachment } : {}),
        ...(filters.length ? { AND: filters } : {}),
      },
      orderBy: [{ date: 'desc' }, { uid: 'desc' }],
      take,
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    })

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.messages.list',
      targetType: 'email',
      accountId,
      metadata: { take, search: Boolean(search), count: messages.length, defaultScoped: scopedAccounts.defaultScoped },
    })

    ctx.body = {
      defaultScoped: scopedAccounts.defaultScoped,
      messages: messages.map((message) => ({
        ...mapEmailRecord(message),
        bodyHtml: undefined,
        bodyText: undefined,
        account: message.account,
        untrustedContent: true,
      })),
    }
  })

  router.get('/api/agent/messages/:id/attachments', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    const { agent, accountId } = await requireAgentEmailPermission(ctx, id, 'canRead')
    const email = await prisma.email.findUnique({
      where: { id },
      select: {
        id: true,
        isDeleted: true,
        attachments: {
          select: {
            id: true,
            filename: true,
            contentType: true,
            size: true,
            disposition: true,
            content: true,
            contentPath: true,
            scanStatus: true,
            scanVerdict: true,
            scanDetail: true,
            pdfPageCount: true,
            previewStatus: true,
            previewError: true,
          },
        },
      },
    })
    if (!email || email.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.attachments.list',
      targetType: 'email',
      targetId: id,
      accountId,
      metadata: { count: email.attachments.length },
    })

    ctx.body = {
      attachments: email.attachments.map(({ content: _content, contentPath: _contentPath, ...attachment }) => ({
        ...attachment,
        downloadable: Boolean(_content || _contentPath) && attachment.scanStatus === 'clean',
      })),
    }
  })

  router.post('/api/agent/attachments/upload', async (ctx) => {
    const agent = await requireAgent(ctx)
    const body = asRecord(ctx.request.body)
    const accountId = normalizeOptionalId(body.accountId, 'accountId') ?? ''
    if (!accountId) {
      throw createHttpError(400, '发件邮箱不能为空', 'ACCOUNT_ID_REQUIRED')
    }
    await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canSend')

    try {
      await assertWritableAccount(accountId)
      const contentBase64 = typeof body.contentBase64 === 'string' ? body.contentBase64 : ''
      const attachment = await createUploadedDraftAttachmentLocal(accountId, {
        filename: typeof body.filename === 'string' ? body.filename : '',
        contentType: typeof body.contentType === 'string' && body.contentType.trim()
          ? body.contentType
          : 'application/octet-stream',
        size: typeof body.size === 'number' && Number.isFinite(body.size)
          ? Math.trunc(body.size)
          : Buffer.from(contentBase64, 'base64').length,
        contentBase64,
      })

      await auditAgentSuccessLocal(ctx, agent, {
        action: 'agent.attachment.upload',
        targetType: 'mailAttachment',
        targetId: attachment.id,
        accountId,
        metadata: {
          filename: attachment.filename,
          contentType: attachment.contentType,
          size: attachment.size,
          scanStatus: attachment.scanStatus,
          previewStatus: attachment.previewStatus,
        },
      })

      ctx.body = { attachment: mapAttachmentRecord(attachment as unknown as Record<string, unknown>) }
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'agent',
        actorId: agent.id,
        actorEmail: agent.name,
        action: 'agent.attachment.upload',
        accountId,
        status: 'failure',
        errorSummary: getUnknownErrorMessage(error),
        metadata: {
          filename: typeof body.filename === 'string' ? body.filename : null,
          contentType: typeof body.contentType === 'string' ? body.contentType : null,
          size: typeof body.size === 'number' ? body.size : null,
        },
      })
      throw error
    }
  })

  router.get('/api/agent/messages/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    const { agent, accountId } = await requireAgentEmailPermission(ctx, id, 'canRead')
    const email = await prisma.email.findUnique({
      where: { id },
      include: {
        attachments: {
          select: {
            id: true,
            filename: true,
            contentType: true,
            size: true,
            disposition: true,
          },
        },
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    })
    if (!email || email.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.message.read',
      targetType: 'email',
      targetId: id,
      accountId,
      metadata: { hasAttachment: email.hasAttachment },
    })

    ctx.body = {
      message: {
        ...mapEmailRecord(email),
        labels: deserializeStringArray(email.labelsJson),
        bodyHtml: undefined,
        bodyText: email.bodyText ?? email.snippet ?? '',
        account: email.account,
        attachments: email.attachments,
        untrustedContent: true,
        htmlOmitted: true,
      },
    }
  })

  router.patch('/api/agent/messages/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    const { agent, accountId } = await requireAgentEmailPermission(ctx, id, 'canWrite')
    const body = normalizeAgentEmailUpdatePayload(ctx.request.body)
    if (body.isDeleted === true) {
      // A delete confirmation only covers deletion, never other fields in the patch.
      const operationId = asRecord(ctx.request.body).operationId ?? ctx.query.operationId
      return deleteMessage(ctx, id, operationId)
    }

    const existing = await prisma.email.findUnique({
      where: { id },
      select: { folder: true },
    })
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
        ...(body.folder ? { folder: body.folder } : {}),
        ...(Array.isArray(body.labels) ? { labelsJson: JSON.stringify(body.labels) } : {}),
      },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    })
    const remoteSync = Object.keys(remotePayload).length > 0
      ? await syncRemoteEmailState(id, remotePayload)
      : { ok: true, skipped: true, reason: 'no-remote-state-change' }
    if (remotePayload.folder) {
      const current = await prisma.email.findUniqueOrThrow({ where: { id }, select: { folder: true, labelsJson: true, uid: true } })
      Object.assign(updated, current)
    }

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.message.update',
      targetType: 'email',
      targetId: id,
      accountId,
      metadata: { fields: Object.keys(body), remoteSync },
    })

    ctx.body = {
      message: {
        ...mapEmailRecord(updated),
        bodyHtml: undefined,
        bodyText: undefined,
        account: updated.account,
        untrustedContent: true,
      },
      remoteSync,
    }
  })

  router.delete('/api/agent/messages/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    return deleteMessage(ctx, id, ctx.query.operationId)
  })

  async function deleteMessage(ctx: Koa.Context, id: string, rawOperationId: unknown) {
    const { agent, accountId } = await requireAgentEmailPermission(ctx, id, 'canDelete')
    const existing = await prisma.email.findUnique({
      where: { id },
      select: { id: true, accountId: true, subject: true, fromAddress: true, folder: true, isDeleted: true },
    })
    if (!existing || existing.isDeleted) {
      throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    }

    const operationId = normalizeOptionalQueryString(rawOperationId, 120)
    const confirmed = await assertConfirmedAgentDeleteMessageLocal(operationId, agent, existing)
    if (!confirmed) {
      const operation = await createAgentDeleteMessageOperationLocal(ctx, agent, existing)
      ctx.body = { ok: false, requiresConfirmation: true, operation }
      return
    }

    const updated = await prisma.email.update({
      where: { id, accountId, isDeleted: false },
      data: { isDeleted: true, isNew: false },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    }).catch((error: unknown) => {
      if (isPrismaNotFound(error)) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
      throw error
    })
    const remoteSync = await syncRemoteEmailState(id, { isDeleted: true, sourceFolder: existing.folder })

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.message.delete',
      targetType: 'email',
      targetId: id,
      accountId,
      metadata: { remoteSync },
    })

    ctx.body = {
      message: {
        ...mapEmailRecord(updated),
        bodyHtml: undefined,
        bodyText: undefined,
        account: updated.account,
        untrustedContent: true,
      },
      remoteSync,
    }
  }

  router.post('/api/agent/messages/batch', async (ctx) => {
    const agent = await requireAgent(ctx)
    const body = asRecord(ctx.request.body)
    const ids = normalizeBatchEmailIds(body.ids)
    const action = normalizeBatchEmailAction(body.action)
    const operationId = typeof body.operationId === 'string' ? body.operationId : null
    const { accountId, emails } = await loadAgentBatchEmailsLocal(ids)

    await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canWrite')
    if (action === 'delete') {
      await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canDelete')
    }

    const confirmed = await assertConfirmedAgentBatchMessagesLocal(operationId, agent, accountId, ids, action)
    if (!confirmed) {
      const operation = await createAgentBatchMessagesOperationLocal(ctx, agent, accountId, emails, action)
      ctx.body = { ok: false, requiresConfirmation: true, operation }
      return
    }

    const response = await applyBatchEmailOperationLocal(ids, action)
    await markAgentOperationExecutedLocal(operationId)
    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.messages.batch',
      targetType: 'email',
      accountId,
      metadata: {
        action,
        requestedCount: ids.length,
        successCount: response.successCount,
        failureCount: response.failureCount,
      },
    })

    ctx.body = response
  })
}
