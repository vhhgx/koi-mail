import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { normalizeContactPatchPayload } from '../../utils/contact-validation'
import { serializeContact } from '../../utils/contacts'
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

  const payload = normalizeContactPatchPayload(await readBody(event), { allowScope: user.role === 'admin' })
  const nextScope = payload.scope ?? existing.scope
  const ownerUserId = nextScope === 'personal' ? (existing.ownerUserId ?? user.id) : null

  const contact = await prisma.contact.update({
    where: { id },
    data: {
      ...(typeof payload.email !== 'undefined' ? { email: payload.email } : {}),
      ...(typeof payload.displayName !== 'undefined' ? { displayName: payload.displayName } : {}),
      ...(typeof payload.company !== 'undefined' ? { company: payload.company } : {}),
      ...(typeof payload.notes !== 'undefined' ? { notes: payload.notes } : {}),
      ...(typeof payload.labels !== 'undefined' ? { labelsJson: JSON.stringify(payload.labels) } : {}),
      ...(typeof payload.scope !== 'undefined' ? { scope: nextScope, ownerUserId } : {}),
      source: 'manual',
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'contact.update',
    targetType: 'contact',
    targetId: contact.id,
    metadata: {
      scope: contact.scope,
      email: contact.email,
    },
  })

  return { contact: serializeContact(contact) }
})
