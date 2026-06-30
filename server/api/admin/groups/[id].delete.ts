import { auditSuccess } from '../../../utils/audit'
import { requireAdmin } from '../../../utils/auth'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'GROUP_ID_REQUIRED', '用户组 ID 不能为空')
  }

  const existing = await prisma.userGroup.findUnique({ where: { id }, select: { id: true } })
  if (!existing) {
    throw createApiError(404, 'GROUP_NOT_FOUND', '用户组不存在')
  }

  const group = await prisma.userGroup.delete({ where: { id } })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.userGroup.delete',
    targetType: 'userGroup',
    targetId: id,
    metadata: { name: group.name, roleTemplate: group.roleTemplate },
  })

  return { ok: true }
})
