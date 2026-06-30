import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createApiError(400, 'TEMPLATE_ID_REQUIRED', '模板 ID 不能为空')

  const existing = await prisma.mailTemplate.findUnique({ where: { id } })
  if (!existing) throw createApiError(404, 'TEMPLATE_NOT_FOUND', '模板不存在')
  if (existing.userId !== user.id) throw createApiError(403, 'TEMPLATE_PERMISSION_REQUIRED', '没有该模板的操作权限')

  await prisma.mailTemplate.delete({ where: { id } })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'template.delete',
    targetType: 'mailTemplate',
    targetId: id,
  })

  return { ok: true }
})
