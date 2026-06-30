import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createApiError(400, 'SIGNATURE_ID_REQUIRED', '签名 ID 不能为空')

  const existing = await prisma.mailSignature.findUnique({ where: { id } })
  if (!existing) throw createApiError(404, 'SIGNATURE_NOT_FOUND', '签名不存在')
  if (existing.userId !== user.id) throw createApiError(403, 'SIGNATURE_PERMISSION_REQUIRED', '没有该签名的操作权限')

  await prisma.mailSignature.delete({ where: { id } })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'signature.delete',
    targetType: 'mailSignature',
    targetId: id,
    accountId: existing.accountId,
  })

  return { ok: true }
})
