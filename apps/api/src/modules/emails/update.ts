import type Router from '@koa/router'
import { createHttpError } from '../../shared/errors.js'
import { mapEmailRecord } from './serializer.js'
import { normalizeEmailUpdatePayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireEmailPermission } from '../../shared/permissions.js'
import { syncRemoteEmailState } from '../../../../../server/utils/real-mail.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerEmailsUpdate(router: Router) {
  router.patch('/api/emails/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    }

    const { user } = await requireEmailPermission(ctx, id, 'canWrite')
    const payload = normalizeEmailUpdatePayload(ctx.request.body)
    const existing = await prisma.email.findUnique({
      where: { id },
      select: { id: true, folder: true },
    })

    if (!existing) {
      throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    }

    const updated = await prisma.email.update({
      where: { id },
      data: {
        ...(typeof payload.isRead === 'boolean' ? { isRead: payload.isRead } : {}),
        ...(typeof payload.isRead === 'boolean' && payload.isRead ? { isNew: false } : {}),
        ...(typeof payload.isNew === 'boolean' ? { isNew: payload.isNew } : {}),
        ...(typeof payload.isFlagged === 'boolean' ? { isFlagged: payload.isFlagged } : {}),
        ...(typeof payload.isDeleted === 'boolean' ? { isDeleted: payload.isDeleted } : {}),
        ...(payload.folder ? { folder: payload.folder } : {}),
        ...(Array.isArray(payload.labels) ? { labelsJson: JSON.stringify(payload.labels) } : {}),
      },
      include: {
        attachments: true,
        account: {
          select: {
            id: true,
            email: true,
            provider: true,
            displayName: true,
            alias: true,
            color: true,
            host: true,
            isAgentDedicated: true,
          },
        },
      },
    })
    const remotePayload = {
      ...(typeof payload.isRead === 'boolean' ? { isRead: payload.isRead } : {}),
      ...(typeof payload.isFlagged === 'boolean' ? { isFlagged: payload.isFlagged } : {}),
      ...(typeof payload.isDeleted === 'boolean' ? { isDeleted: payload.isDeleted } : {}),
      ...(payload.folder ? { folder: payload.folder, sourceFolder: existing.folder } : {}),
    }
    const remoteSync = Object.keys(remotePayload).length
      ? await syncRemoteEmailState(id, remotePayload)
      : { ok: true, skipped: true, reason: 'no-remote-state-change' }
    if (remotePayload.folder) {
      const current = await prisma.email.findUniqueOrThrow({ where: { id }, select: { folder: true, labelsJson: true, uid: true } })
      Object.assign(updated, current)
    }

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.update',
      targetType: 'email',
      targetId: id,
      metadata: { fields: Object.keys(payload), remoteSync },
    })

    ctx.body = {
      email: {
        ...mapEmailRecord(updated),
        account: updated.account,
      },
      remoteSync,
    }
  })
}
