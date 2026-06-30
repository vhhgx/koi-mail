import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'CONTACT_ID_REQUIRED', '联系人 ID 不能为空')
  }

  const existing = await prisma.contact.findUnique({ where: { id } })
  if (!existing) {
    throw createApiError(404, 'CONTACT_NOT_FOUND', '联系人不存在')
  }
  if (existing.scope === 'shared' && user.role !== 'admin') {
    throw createApiError(403, 'ADMIN_REQUIRED', '需要管理员权限')
  }
  if (existing.scope !== 'shared' && existing.ownerUserId !== user.id) {
    throw createApiError(403, 'CONTACT_PERMISSION_REQUIRED', '没有该联系人的操作权限')
  }

  await prisma.contact.delete({ where: { id } })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'contact.delete',
    targetType: 'contact',
    targetId: id,
    metadata: {
      scope: existing.scope,
      email: existing.email,
    },
  })

  return { ok: true }
})
