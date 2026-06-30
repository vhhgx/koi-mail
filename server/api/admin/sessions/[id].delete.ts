import { destroySession, getCurrentSession, requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const currentSession = await getCurrentSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Session id is required' })
  }

  const session = await prisma.session.update({
    where: { id },
    data: { revokedAt: new Date() },
    include: {
      user: {
        select: { id: true, email: true },
      },
    },
  })

  const revokedCurrent = currentSession?.id === session.id
  if (revokedCurrent) {
    await destroySession(event)
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.session.revoke',
    targetType: 'session',
    targetId: id,
    metadata: {
      revokedUserId: session.userId,
      revokedUserEmail: session.user.email,
      revokedCurrent,
    },
  })

  return { ok: true, revokedCurrent }
})
