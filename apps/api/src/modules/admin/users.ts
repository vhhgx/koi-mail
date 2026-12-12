import type Router from '@koa/router'
import { createHttpError } from '../../shared/errors.js'
import { hashPassword } from '../auth/password.js'
import { managedUserInclude } from './includes.js'
import { normalizeManagedUserCreatePayload, normalizeManagedUserPatchPayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAdmin } from '../../shared/session.js'
import { serializeManagedUser } from './authorization.js'
import { stopIdleWatcher } from '../../../../../server/utils/idle-watchers.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAdminUsers(router: Router) {
  router.get('/api/admin/users', async (ctx) => {
    await requireAdmin(ctx)
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      include: managedUserInclude(),
    })
    ctx.body = { users: users.map(serializeManagedUser) }
  })

  router.post('/api/admin/users', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const payload = normalizeManagedUserCreatePayload(ctx.request.body)
    const user = await prisma.user.create({
      data: {
        email: payload.email,
        displayName: payload.displayName,
        passwordHash: await hashPassword(payload.password),
        role: payload.role,
        status: payload.status,
        mailboxPermissions: {
          create: payload.role === 'admin' ? [] : payload.permissions,
        },
      },
      include: managedUserInclude(),
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.user.create',
      targetType: 'user',
      targetId: user.id,
      metadata: {
        role: user.role,
        status: user.status,
        permissionsCount: user.mailboxPermissions.length,
      },
    })

    ctx.body = { user: serializeManagedUser(user) }
  })

  router.patch('/api/admin/users/:id', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '用户 ID 不能为空', 'USER_ID_REQUIRED')

    const payload = normalizeManagedUserPatchPayload(ctx.request.body)
    if (admin.id === id && payload.status === 'disabled') {
      throw createHttpError(400, '不能禁用当前登录账号', 'SELF_DISABLE_FORBIDDEN')
    }

    const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw createHttpError(404, '用户不存在', 'USER_NOT_FOUND')

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(payload.email ? { email: payload.email } : {}),
          ...(typeof payload.displayName !== 'undefined' ? { displayName: payload.displayName } : {}),
          ...(payload.password ? { passwordHash: await hashPassword(payload.password) } : {}),
          ...(payload.role ? { role: payload.role } : {}),
          ...(payload.status ? { status: payload.status } : {}),
        },
      })

      if (payload.password || payload.status === 'disabled') {
        await tx.session.deleteMany({ where: { userId: id } })
      }

      if (payload.permissions) {
        await tx.userMailboxPermission.deleteMany({ where: { userId: id } })
        const role = payload.role ?? (await tx.user.findUniqueOrThrow({ where: { id }, select: { role: true } })).role
        if (role !== 'admin' && payload.permissions.length) {
          await tx.userMailboxPermission.createMany({
            data: payload.permissions.map((permission) => ({ userId: id, ...permission })),
          })
        }
      }
    })

    const user = await prisma.user.findUniqueOrThrow({
      where: { id },
      include: managedUserInclude(),
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.user.update',
      targetType: 'user',
      targetId: id,
      metadata: {
        role: user.role,
        status: user.status,
        passwordChanged: Boolean(payload.password),
        permissionsUpdated: Boolean(payload.permissions),
        permissionsCount: user.mailboxPermissions.length,
      },
    })

    ctx.body = { user: serializeManagedUser(user) }
  })

  router.delete('/api/admin/users/:id', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '用户 ID 不能为空', 'USER_ID_REQUIRED')
    if (admin.id === id) throw createHttpError(400, '不能删除当前登录账号', 'SELF_DELETE_FORBIDDEN')

    const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw createHttpError(404, '用户不存在', 'USER_NOT_FOUND')

    const personalAccounts = await prisma.account.findMany({ where: { ownerUserId: id }, select: { id: true } })
    await prisma.$transaction([
      prisma.sentMessage.updateMany({
        where: { status: 'scheduled', OR: [{ scheduledByUserId: id }, { senderUserId: id }] },
        data: { status: 'failed', error: '原发件人已删除，取消定时发送' },
      }),
      prisma.account.updateMany({ where: { ownerUserId: id }, data: {
        status: 'disabled', adminVisible: false, syncEnabled: false, idleEnabled: false,
      } }),
      prisma.systemSetting.deleteMany({ where: { key: { startsWith: 'ai.user.' + id + '.' } } }),
      prisma.agentApp.updateMany({ where: { createdByUserId: id }, data: { status: 'disabled' } }),
      prisma.user.delete({ where: { id } }),
    ])
    await Promise.allSettled(personalAccounts.map(account => stopIdleWatcher(account.id)))
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.user.delete',
      targetType: 'user',
      targetId: id,
    })
    ctx.body = { ok: true }
  })
}
