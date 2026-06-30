import { auditSuccess } from '../../utils/audit'
import { requireAccountPermission, requireUser } from '../../utils/auth'
import { normalizeSignaturePatchPayload } from '../../utils/template-validation'
import { enforceDefaultSignature, serializeSignature } from '../../utils/templates'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createApiError(400, 'SIGNATURE_ID_REQUIRED', '签名 ID 不能为空')

  const existing = await prisma.mailSignature.findUnique({ where: { id } })
  if (!existing) throw createApiError(404, 'SIGNATURE_NOT_FOUND', '签名不存在')
  if (existing.userId !== user.id) throw createApiError(403, 'SIGNATURE_PERMISSION_REQUIRED', '没有该签名的操作权限')

  const payload = normalizeSignaturePatchPayload(await readBody(event))
  if (payload.accountId) {
    await requireAccountPermission(event, payload.accountId, 'canSend')
  }

  const signature = await prisma.mailSignature.update({
    where: { id },
    data: payload,
  })

  if (signature.isDefault) {
    await enforceDefaultSignature(user.id, signature.id, signature.accountId)
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'signature.update',
    targetType: 'mailSignature',
    targetId: signature.id,
    accountId: signature.accountId,
    metadata: { isDefault: signature.isDefault },
  })

  return { signature: serializeSignature(signature) }
})
