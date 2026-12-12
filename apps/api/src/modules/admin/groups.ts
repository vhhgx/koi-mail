import type Router from '@koa/router'
import { buildAuthorizationOverview, serializeUserGroup } from './authorization.js'
import { createHttpError } from '../../shared/errors.js'
import { managedGroupInclude, managedUserInclude } from './includes.js'
import { normalizeUserGroupCreatePayload, normalizeUserGroupPatchPayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAdmin } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAdminGroups(router: Router) {
  router.get('/api/admin/groups', async (ctx) => {
    await requireAdmin(ctx)
    const groups = await prisma.userGroup.findMany({
      orderBy: { createdAt: 'asc' },
      include: managedGroupInclude(),
    })
    ctx.body = { groups: groups.map(serializeUserGroup) }
  })

  router.post('/api/admin/groups', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const payload = normalizeUserGroupCreatePayload(ctx.request.body)
    const group = await prisma.userGroup.create({
      data: {
        name: payload.name,
        description: payload.description,
        roleTemplate: payload.roleTemplate,
        status: payload.status,
        members: {
          create: payload.memberUserIds.map((userId) => ({ userId })),
        },
        permissions: {
          create: payload.permissions,
        },
      },
      include: managedGroupInclude(),
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.userGroup.create',
      targetType: 'userGroup',
      targetId: group.id,
      metadata: {
        status: group.status,
        roleTemplate: group.roleTemplate,
        memberCount: group.members.length,
        permissionsCount: group.permissions.length,
      },
    })

    ctx.body = { group: serializeUserGroup(group) }
  })

  router.patch('/api/admin/groups/:id', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '用户组 ID 不能为空', 'GROUP_ID_REQUIRED')

    const payload = normalizeUserGroupPatchPayload(ctx.request.body)
    const existing = await prisma.userGroup.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw createHttpError(404, '用户组不存在', 'GROUP_NOT_FOUND')

    await prisma.$transaction(async (tx) => {
      await tx.userGroup.update({
        where: { id },
        data: {
          ...(payload.name ? { name: payload.name } : {}),
          ...(typeof payload.description !== 'undefined' ? { description: payload.description } : {}),
          ...(typeof payload.roleTemplate !== 'undefined' ? { roleTemplate: payload.roleTemplate } : {}),
          ...(payload.status ? { status: payload.status } : {}),
        },
      })

      if (payload.memberUserIds) {
        await tx.userGroupMember.deleteMany({ where: { groupId: id } })
        if (payload.memberUserIds.length) {
          await tx.userGroupMember.createMany({
            data: payload.memberUserIds.map((userId) => ({ groupId: id, userId })),
          })
        }
      }

      if (payload.permissions) {
        await tx.userGroupMailboxPermission.deleteMany({ where: { groupId: id } })
        if (payload.permissions.length) {
          await tx.userGroupMailboxPermission.createMany({
            data: payload.permissions.map((permission) => ({ groupId: id, ...permission })),
          })
        }
      }
    })

    const group = await prisma.userGroup.findUniqueOrThrow({
      where: { id },
      include: managedGroupInclude(),
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.userGroup.update',
      targetType: 'userGroup',
      targetId: id,
      metadata: {
        status: group.status,
        roleTemplate: group.roleTemplate,
        membersUpdated: Boolean(payload.memberUserIds),
        permissionsUpdated: Boolean(payload.permissions),
        memberCount: group.members.length,
        permissionsCount: group.permissions.length,
      },
    })

    ctx.body = { group: serializeUserGroup(group) }
  })

  router.delete('/api/admin/groups/:id', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '用户组 ID 不能为空', 'GROUP_ID_REQUIRED')

    const existing = await prisma.userGroup.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw createHttpError(404, '用户组不存在', 'GROUP_NOT_FOUND')

    const group = await prisma.userGroup.delete({ where: { id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.userGroup.delete',
      targetType: 'userGroup',
      targetId: id,
      metadata: { name: group.name, roleTemplate: group.roleTemplate },
    })
    ctx.body = { ok: true }
  })

  router.get('/api/admin/authorizations', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const [users, accounts, groups] = await Promise.all([
      prisma.user.findMany({
        orderBy: { createdAt: 'asc' },
        include: managedUserInclude(),
      }),
      prisma.account.findMany({
        where: { ownerUserId: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, email: true, provider: true, displayName: true, status: true },
      }),
      prisma.userGroup.findMany({
        orderBy: { createdAt: 'asc' },
        include: managedGroupInclude(),
      }),
    ])

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.authorizationOverview.read',
      targetType: 'authorization',
      metadata: {
        users: users.length,
        accounts: accounts.length,
        groups: groups.length,
      },
    })

    ctx.body = buildAuthorizationOverview(users, accounts, groups)
  })
}
