import { auditSuccess } from '../../../utils/audit'
import { requireAdmin } from '../../../utils/auth'
import { normalizeGroupCreatePayload } from '../../../utils/group-validation'
import { prisma } from '../../../utils/prisma'
import { serializeUserGroup } from '../../../utils/group-serialization'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const payload = normalizeGroupCreatePayload(await readBody(event))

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

  return { group: serializeUserGroup(group) }
})
