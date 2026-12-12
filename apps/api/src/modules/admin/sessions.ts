import type Router from '@koa/router'
import { createHttpError, isPrismaNotFound } from '../../shared/errors.js'
import { destroySession, getCurrentSession, requireAdmin } from '../../shared/session.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAdminSessions(router: Router) {
  router.get('/api/admin/sessions', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const currentSession = await getCurrentSession(ctx)
    const includeRevoked = ctx.query.includeRevoked === 'true'
    const sessions = await prisma.session.findMany({
      where: {
        expiresAt: { gt: new Date() },
        ...(includeRevoked ? {} : { revokedAt: null }),
      },
      orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      include: {
        user: {
          select: { id: true, email: true, displayName: true, role: true, status: true },
        },
      },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.session.list',
      targetType: 'session',
      metadata: { includeRevoked, count: sessions.length },
    })

    ctx.body = {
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

  router.delete('/api/admin/sessions/:id', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const currentSession = await getCurrentSession(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Session id is required', 'SESSION_ID_REQUIRED')

    const session = await prisma.session.update({
      where: { id },
      data: { revokedAt: new Date() },
      include: { user: { select: { id: true, email: true } } },
    }).catch((error) => {
      if (isPrismaNotFound(error)) throw createHttpError(404, 'Session not found', 'SESSION_NOT_FOUND')
      throw error
    })
    const revokedCurrent = currentSession?.id === session.id
    if (revokedCurrent) {
      await destroySession(ctx)
    }

    await writeAuditLog(ctx, {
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

    ctx.body = { ok: true, revokedCurrent }
  })
}
