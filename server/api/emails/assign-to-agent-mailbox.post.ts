import { normalizeBatchEmailIds } from '../../utils/email-batch'
import { requireAccountPermission, requireEmailPermission, requireUser } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

const TARGET_FOLDER = 'INBOX'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)
  const ids = normalizeBatchEmailIds(body?.ids)
  const targetAccountId = normalizeTargetAccountId(body?.targetAccountId)

  const targetAccount = await prisma.account.findUnique({
    where: { id: targetAccountId },
    select: { id: true, email: true, isAgentDedicated: true, defaultAgentAppId: true },
  })

  if (!targetAccount) {
    throw createApiError(404, 'AGENT_DEDICATED_ACCOUNT_NOT_FOUND', '目标专属 Agent 邮箱不存在')
  }
  if (!targetAccount.isAgentDedicated) {
    throw createApiError(400, 'AGENT_DEDICATED_ACCOUNT_REQUIRED', '目标邮箱不是 Agent 专属邮箱')
  }

  await requireAccountPermission(event, targetAccount.id, 'canWrite')
  for (const id of ids) {
    await requireEmailPermission(event, id, 'canWrite')
  }

  const sourceEmails = await prisma.email.findMany({
    where: { id: { in: ids } },
    include: {
      attachments: {
        select: {
          filename: true,
          contentType: true,
          size: true,
        },
      },
    },
  })
  const sourceById = new Map(sourceEmails.map((email) => [email.id, email]))
  const results: Array<{ id: string, ok: boolean, assignedEmailId?: string, skipped?: boolean, error?: string }> = []

  await prisma.$transaction(async (tx) => {
    const maxUid = await tx.email.aggregate({
      where: { accountId: targetAccount.id, folder: TARGET_FOLDER },
      _max: { uid: true },
    })
    let nextUid = (maxUid._max.uid ?? 0) + 1

    for (const id of ids) {
      const source = sourceById.get(id)
      if (!source) {
        results.push({ id, ok: false, error: '邮件不存在' })
        continue
      }
      if (source.accountId === targetAccount.id || mergeLabels(source.labelsJson, []).some((label) => label.startsWith('assigned-source:'))) {
        results.push({ id, ok: true, assignedEmailId: source.id, skipped: true })
        continue
      }

      const existingAssignment = await tx.email.findFirst({
        where: {
          accountId: targetAccount.id,
          folder: TARGET_FOLDER,
          messageId: source.messageId,
          labelsJson: { contains: `assigned-source:${source.id}` },
        },
        select: { id: true },
      })
      if (existingAssignment) {
        results.push({ id, ok: true, assignedEmailId: existingAssignment.id, skipped: true })
        continue
      }

      const labels = mergeLabels(source.labelsJson, [
        'Agent Assigned',
        `assigned-source:${source.id}`,
        `assigned-from:${source.accountId}`,
      ])

      const assigned = await tx.email.create({
        data: {
          accountId: targetAccount.id,
          messageId: source.messageId,
          inReplyTo: source.inReplyTo,
          referencesJson: source.referencesJson,
          uid: nextUid++,
          folder: TARGET_FOLDER,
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
        },
      })

      results.push({ id, ok: true, assignedEmailId: assigned.id })
    }
  })

  const successCount = results.filter((result) => result.ok && !result.skipped).length
  const skippedCount = results.filter((result) => result.ok && result.skipped).length
  const failureCount = results.filter((result) => !result.ok).length

  await auditSuccess(event, {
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
      successCount,
      skippedCount,
      failureCount,
      sourceEmailIds: ids,
    },
  })

  return {
    ok: failureCount === 0,
    targetAccount: {
      id: targetAccount.id,
      email: targetAccount.email,
      defaultAgentAppId: targetAccount.defaultAgentAppId,
    },
    successCount,
    skippedCount,
    failureCount,
    results,
  }
})

function normalizeTargetAccountId(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 80 || /[\u0000-\u001f]/.test(value)) {
    throw createApiError(400, 'TARGET_ACCOUNT_ID_INVALID', '目标专属 Agent 邮箱 ID 不正确')
  }
  return value.trim()
}

function mergeLabels(labelsJson: string, labels: string[]) {
  let existing: string[] = []
  try {
    const parsed = JSON.parse(labelsJson)
    existing = Array.isArray(parsed) ? parsed.filter((label) => typeof label === 'string') : []
  } catch {
    existing = []
  }

  return [...new Set([...existing, ...labels])]
}
