import { auditSuccess } from '../../../utils/audit'
import { requireAdmin } from '../../../utils/auth'
import { serializeUserGroup } from '../../../utils/group-serialization'
import { normalizeGroupPatchPayload } from '../../../utils/group-validation'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'GROUP_ID_REQUIRED', '用户组 ID 不能为空')
  }

  const payload = normalizeGroupPatchPayload(await readBody(event))
  const existing = await prisma.userGroup.findUnique({ where: { id }, select: { id: true } })
  if (!existing) {
    throw createApiError(404, 'GROUP_NOT_FOUND', '用户组不存在')
  }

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
    include: {
      members: {
        include: {
          user: {
            select: { id: true, email: true, displayName: true, role: true, status: true },
          },
        },
      },
      permissions: {
        include: {
          account: {
            select: { id: true, email: true, provider: true, displayName: true },
          },
        },
      },
    },
  })

  await auditSuccess(event, {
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

  return { group: serializeUserGroup(group) }
})
