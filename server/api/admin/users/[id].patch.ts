import { hashPassword, requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'
import { normalizeUserPatchPayload } from '../../../utils/user-validation'
import { serializeManagedUser } from '../../../utils/user-serialization'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'USER_ID_REQUIRED', '用户 ID 不能为空')
  }

  const payload = normalizeUserPatchPayload(await readBody(event))
  if (admin.id === id && payload.status === 'disabled') {
    throw createApiError(400, 'SELF_DISABLE_FORBIDDEN', '不能禁用当前登录账号')
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } })
  if (!existing) {
    throw createApiError(404, 'USER_NOT_FOUND', '用户不存在')
  }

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
    include: {
      mailboxPermissions: {
        include: {
          account: {
            select: { id: true, email: true, provider: true, displayName: true },
          },
        },
      },
      groupMemberships: {
        include: {
          group: {
            include: {
              permissions: {
                include: {
                  account: {
                    select: { id: true, email: true, provider: true, displayName: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  await auditSuccess(event, {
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

  return { user: serializeManagedUser(user) }
})
