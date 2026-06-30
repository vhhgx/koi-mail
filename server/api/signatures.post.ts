import { auditSuccess } from '../utils/audit'
import { requireAccountPermission, requireUser } from '../utils/auth'
import { normalizeSignaturePayload } from '../utils/template-validation'
import { enforceDefaultSignature, serializeSignature } from '../utils/templates'
import { prisma } from '../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const payload = normalizeSignaturePayload(await readBody(event))

  if (payload.accountId) {
    await requireAccountPermission(event, payload.accountId, 'canSend')
  }

  const signature = await prisma.mailSignature.create({
    data: {
      userId: user.id,
      accountId: payload.accountId,
      name: payload.name,
      contentText: payload.contentText,
      isDefault: payload.isDefault,
    },
  })

  if (signature.isDefault) {
    await enforceDefaultSignature(user.id, signature.id, signature.accountId)
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'signature.create',
    targetType: 'mailSignature',
    targetId: signature.id,
    accountId: signature.accountId,
    metadata: { isDefault: signature.isDefault },
  })

  return { signature: serializeSignature(signature) }
})
