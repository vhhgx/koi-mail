import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { normalizeTemplatePatchPayload } from '../../utils/template-validation'
import { serializeTemplate } from '../../utils/templates'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createApiError(400, 'TEMPLATE_ID_REQUIRED', '模板 ID 不能为空')

  const existing = await prisma.mailTemplate.findUnique({ where: { id } })
  if (!existing) throw createApiError(404, 'TEMPLATE_NOT_FOUND', '模板不存在')
  if (existing.userId !== user.id) throw createApiError(403, 'TEMPLATE_PERMISSION_REQUIRED', '没有该模板的操作权限')

  const template = await prisma.mailTemplate.update({
    where: { id },
    data: normalizeTemplatePatchPayload(await readBody(event)),
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'template.update',
    targetType: 'mailTemplate',
    targetId: template.id,
  })

  return { template: serializeTemplate(template) }
})
