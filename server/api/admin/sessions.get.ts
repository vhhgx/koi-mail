import { getCurrentSession, requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const currentSession = await getCurrentSession(event)
  const query = getQuery(event)
  const includeRevoked = query.includeRevoked === 'true'

  const sessions = await prisma.session.findMany({
    where: {
      expiresAt: { gt: new Date() },
      ...(includeRevoked ? {} : { revokedAt: null }),
    },
    orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }],
    take: 200,
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          status: true,
        },
      },
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.session.list',
    targetType: 'session',
    metadata: { includeRevoked, count: sessions.length },
  })

  return {
    sessions: sessions.map((session) => ({
      id: session.id,
      userId: session.userId,
      user: session.user,
      ip: session.ip,
      userAgent: session.userAgent,
      lastSeenAt: session.lastSeenAt,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      isCurrent: currentSession?.id === session.id,
    })),
  }
})
