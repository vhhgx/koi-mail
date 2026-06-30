import { prisma } from '../../utils/prisma'
import { mapEmailRecord, deserializeLabels } from '../../utils/mail'
import { syncRemoteEmailState } from '../../utils/real-mail'
import { labelsForFolder, normalizeEmailUpdatePayload } from '../../utils/email-update-validation'
import { requireEmailPermission } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { user } = await requireEmailPermission(event, id, 'canWrite')

  const body = normalizeEmailUpdatePayload(await readBody(event))

  const existing = await prisma.email.findUnique({
    where: { id },
    select: { folder: true },
  })

  if (!existing) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const remotePayload = {
    ...(typeof body.isRead === 'boolean' ? { isRead: body.isRead } : {}),
    ...(typeof body.isFlagged === 'boolean' ? { isFlagged: body.isFlagged } : {}),
    ...(typeof body.isDeleted === 'boolean' ? { isDeleted: body.isDeleted } : {}),
    ...(body.folder ? { folder: body.folder, sourceFolder: existing.folder } : {}),
  }

  let updated = await prisma.email.update({
    where: { id },
    data: {
      ...(typeof body.isRead === 'boolean' ? { isRead: body.isRead } : {}),
      ...(typeof body.isRead === 'boolean' && body.isRead ? { isNew: false } : {}),
      ...(typeof body.isNew === 'boolean' ? { isNew: body.isNew } : {}),
      ...(typeof body.isFlagged === 'boolean' ? { isFlagged: body.isFlagged } : {}),
      ...(typeof body.isDeleted === 'boolean' ? { isDeleted: body.isDeleted } : {}),
      ...(body.folder ? { folder: body.folder } : {}),
      ...(Array.isArray(body.labels) ? { labelsJson: JSON.stringify(body.labels) } : {}),
    },
    include: {
      attachments: true,
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })
  const shouldSyncRemote = Object.keys(remotePayload).length > 0
  const remoteSync = shouldSyncRemote
    ? await syncRemoteEmailState(id, remotePayload)
    : { ok: true, skipped: true, reason: 'no-remote-state-change' }

  if (remoteSync.ok && 'folder' in remoteSync && typeof remoteSync.folder === 'string' && remoteSync.folder !== updated.folder) {
    updated = await prisma.email.update({
      where: { id },
      data: {
        folder: remoteSync.folder,
        labelsJson: JSON.stringify(labelsForFolder(remoteSync.folder)),
      },
      include: {
        attachments: true,
        account: {
          select: {
            id: true,
            email: true,
            provider: true,
            displayName: true,
            isAgentDedicated: true,
          },
        },
      },
    })
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'email.update',
    targetType: 'email',
    targetId: id,
    accountId: updated.accountId,
    metadata: {
      fields: Object.keys(body),
      remoteSync,
    },
  })

  return {
    email: {
      ...mapEmailRecord(updated),
      labels: deserializeLabels(updated.labelsJson),
      account: updated.account,
    },
    remoteSync,
  }
})
