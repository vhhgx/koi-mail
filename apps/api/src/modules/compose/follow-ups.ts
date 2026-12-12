import type Router from '@koa/router'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerComposeFollowUps(router: Router) {
  router.post('/api/follow-ups/:id/dismiss', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const sent = await prisma.sentMessage.findUnique({ where: { id }, select: { id: true, accountId: true } })
    if (!sent) throw createHttpError(404, '发信记录不存在', 'SENT_MESSAGE_NOT_FOUND')
    await requireAccountPermission(ctx, sent.accountId, 'canWrite')
    await prisma.sentMessage.update({ where: { id }, data: { followUpStatus: 'dismissed' } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'followup.dismiss',
      targetType: 'sentMessage',
      targetId: id,
    })
    ctx.body = { ok: true }
  })
}
