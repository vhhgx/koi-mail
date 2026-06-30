import { requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'USER_ID_REQUIRED', '用户 ID 不能为空')
  }

  if (admin.id === id) {
    throw createApiError(400, 'SELF_DELETE_FORBIDDEN', '不能删除当前登录账号')
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } })
  if (!existing) {
    throw createApiError(404, 'USER_NOT_FOUND', '用户不存在')
  }

  await prisma.user.delete({ where: { id } })
  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.user.delete',
    targetType: 'user',
    targetId: id,
  })
  return { ok: true }
})
