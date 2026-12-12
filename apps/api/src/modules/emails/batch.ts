import type Router from '@koa/router'
import { applyBatchEmailOperationLocal, normalizeBatchEmailAction, normalizeBatchEmailIds } from './batch-actions.js'
import { asRecord, deserializeStringArray } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { inferFolderRole } from '../sync/folders.js'
import { markEmailsReadRemoteBatch } from '../../../../../server/utils/real-mail.js'
import { normalizeId } from '../admin/validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission, requireEmailPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerEmailsBatch(router: Router) {
  router.post('/api/emails/mark-all-read', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const accountId = typeof body.accountId === 'string' && body.accountId.trim() ? body.accountId.trim() : undefined
    const folder = typeof body.folder === 'string' && body.folder.trim() && body.folder !== 'all' ? body.folder.trim() : undefined
    const view = typeof body.view === 'string' ? body.view : 'all'

    if (accountId) {
      await requireAccountPermission(ctx, accountId, 'canWrite')
    }

    const authorizedAccountIds = accountId
      ? [accountId]
      : await getAuthorizedAccountIds(user, 'canWrite')

    if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = { updatedCount: 0, remoteSyncedCount: 0, remoteErrors: [] }
      return
    }

    const archiveFoldersForMarkRead = view === 'archive'
      ? (await prisma.email.findMany({
          where: {
            isDeleted: false,
            ...(accountId
              ? { accountId }
              : authorizedAccountIds
                ? { accountId: { in: authorizedAccountIds } }
                : {}),
          },
          distinct: ['folder'],
          select: { folder: true },
        }))
          .map(({ folder }) => folder)
          .filter((f) => inferFolderRole(f) === 'archive' || f.toLowerCase() === 'archive')
      : []

    const where: Record<string, unknown> = {
      isDeleted: false,
      isRead: false,
      ...(accountId
        ? { accountId }
        : authorizedAccountIds
          ? { accountId: { in: authorizedAccountIds } }
          : {}),
      ...(folder ? { folder } : {}),
      ...(view === 'new'
        ? { isNew: true }
        : view === 'starred'
          ? { isFlagged: true }
          : view === 'archive'
            ? { folder: { in: archiveFoldersForMarkRead } }
            : {}),
    }

    const unreadEmails = await prisma.email.findMany({
      where,
      select: {
        id: true,
        accountId: true,
        folder: true,
        remoteFolder: true,
        uidValidity: true,
        uid: true,
      },
    })

    if (!unreadEmails.length) {
      ctx.body = { updatedCount: 0, remoteSyncedCount: 0, remoteErrors: [] }
      return
    }

    const remoteResult = await markEmailsReadRemoteBatch(unreadEmails)
    const failedAccountIds = new Set(remoteResult.errors.map((item) => item.accountId))
    const idsToMarkRead = unreadEmails
      .filter((item) => !failedAccountIds.has(item.accountId))
      .map((item) => item.id)

    let updatedCount = 0
    if (idsToMarkRead.length) {
      const result = await prisma.email.updateMany({
        where: { id: { in: idsToMarkRead } },
        data: { isRead: true, isNew: false },
      })
      updatedCount = result.count
    }

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.mark_all_read',
      targetType: 'email',
      accountId: accountId ?? null,
      metadata: {
        view,
        folder: folder ?? null,
        matchedCount: unreadEmails.length,
        updatedCount,
        remoteSyncedCount: remoteResult.syncedCount,
        remoteErrorCount: remoteResult.errors.length,
      },
    })

    ctx.body = {
      updatedCount,
      remoteSyncedCount: remoteResult.syncedCount,
      remoteErrors: remoteResult.errors,
    }
  })

  router.post('/api/emails/batch', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const ids = normalizeBatchEmailIds(body.ids)
    const action = normalizeBatchEmailAction(body.action)
    for (const id of ids) {
      await requireEmailPermission(ctx, id, 'canWrite')
    }
    const response = await applyBatchEmailOperationLocal(ids, action)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.batch',
      targetType: 'email',
      metadata: {
        action,
        requestedCount: ids.length,
        successCount: response.successCount,
        failureCount: response.failureCount,
      },
    })
    ctx.body = response
  })

  router.post('/api/emails/assign-to-agent-mailbox', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const ids = normalizeBatchEmailIds(body.ids)
    const targetAccountId = normalizeId(body.targetAccountId, '目标专属 Agent 邮箱')
    const targetAccount = await prisma.account.findUnique({
      where: { id: targetAccountId },
      select: { id: true, email: true, isAgentDedicated: true, defaultAgentAppId: true },
    })
    if (!targetAccount) throw createHttpError(404, '目标专属 Agent 邮箱不存在', 'AGENT_DEDICATED_ACCOUNT_NOT_FOUND')
    if (!targetAccount.isAgentDedicated) throw createHttpError(400, '目标邮箱不是 Agent 专属邮箱', 'AGENT_DEDICATED_ACCOUNT_REQUIRED')
    await requireAccountPermission(ctx, targetAccount.id, 'canWrite')
    for (const id of ids) await requireEmailPermission(ctx, id, 'canWrite')

    const sourceEmails = await prisma.email.findMany({ where: { id: { in: ids } } })
    const sourceById = new Map(sourceEmails.map((email) => [email.id, email]))
    const results: Array<{ id: string, ok: boolean, assignedEmailId?: string, skipped?: boolean, error?: string }> = []
    await prisma.$transaction(async (tx) => {
      const maxUid = await tx.email.aggregate({
        where: { accountId: targetAccount.id, folder: 'INBOX' },
        _max: { uid: true },
      })
      let nextUid = (maxUid._max.uid ?? 0) + 1
      for (const id of ids) {
        const source = sourceById.get(id)
        if (!source) {
          results.push({ id, ok: false, error: '邮件不存在' })
          continue
        }
        const sourceLabels = deserializeStringArray(source.labelsJson)
        if (source.accountId === targetAccount.id || source.assignmentSourceEmailId) {
          results.push({ id, ok: true, assignedEmailId: source.id, skipped: true })
          continue
        }
        const existingAssignment = await tx.email.findFirst({
          where: {
            accountId: targetAccount.id,
            folder: 'INBOX',
            assignmentSourceEmailId: source.id,
          },
          select: { id: true },
        })
        if (existingAssignment) {
          results.push({ id, ok: true, assignedEmailId: existingAssignment.id, skipped: true })
          continue
        }
        const labels = [...new Set([
          ...sourceLabels,
          'Agent Assigned',
          `assigned-source:${source.id}`,
          `assigned-from:${source.accountId}`,
        ])]
        const assigned = await tx.email.create({
          data: {
            accountId: targetAccount.id,
            messageId: source.messageId,
            inReplyTo: source.inReplyTo,
            referencesJson: source.referencesJson,
            uid: nextUid++,
            folder: 'INBOX',
            subject: source.subject,
            fromName: source.fromName,
            fromAddress: source.fromAddress,
            to: source.to,
            cc: source.cc,
            date: source.date,
            isRead: source.isRead,
            isNew: true,
            isFlagged: source.isFlagged,
            isDeleted: false,
            labelsJson: JSON.stringify(labels),
            hasAttachment: source.hasAttachment,
            attachmentsJson: source.attachmentsJson,
            remoteImagesJson: source.remoteImagesJson,
            cidImagesJson: source.cidImagesJson,
            snippet: source.snippet,
            bodyText: source.bodyText,
            bodyHtml: source.bodyHtml,
            agentTicketStatus: 'open',
            assignmentSourceEmailId: source.id,
          },
        })
        results.push({ id, ok: true, assignedEmailId: assigned.id })
      }
    })
    const response = {
      ok: results.every((result) => result.ok),
      targetAccount: {
        id: targetAccount.id,
        email: targetAccount.email,
        defaultAgentAppId: targetAccount.defaultAgentAppId,
      },
      successCount: results.filter((result) => result.ok && !result.skipped).length,
      skippedCount: results.filter((result) => result.ok && result.skipped).length,
      failureCount: results.filter((result) => !result.ok).length,
      results,
    }
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.agent_dedicated.assign',
      targetType: 'account',
      targetId: targetAccount.id,
      accountId: targetAccount.id,
      metadata: {
        targetAccountEmail: targetAccount.email,
        defaultAgentAppId: targetAccount.defaultAgentAppId,
        requestedCount: ids.length,
        successCount: response.successCount,
        skippedCount: response.skippedCount,
        failureCount: response.failureCount,
        sourceEmailIds: ids,
      },
    })
    ctx.body = response
  })
}
