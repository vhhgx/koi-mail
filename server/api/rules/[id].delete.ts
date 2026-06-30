import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createApiError(400, 'RULE_ID_REQUIRED', '规则 ID 不能为空')

  const existing = await prisma.mailRule.findUnique({ where: { id } })
  if (!existing) throw createApiError(404, 'RULE_NOT_FOUND', '规则不存在')
  if (existing.userId !== user.id) throw createApiError(403, 'RULE_PERMISSION_REQUIRED', '没有该规则的操作权限')

  await prisma.mailRule.delete({ where: { id } })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'rule.delete',
    targetType: 'mailRule',
    targetId: id,
  })

  return { ok: true }
})
