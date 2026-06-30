import { auditSuccess } from '../../utils/audit'
import { requireAdmin } from '../../utils/auth'
import { normalizeContactPayload } from '../../utils/contact-validation'
import { serializeContact } from '../../utils/contacts'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const payload = normalizeContactPayload(await readBody(event), { allowScope: true })
  const scope = payload.scope
  const ownerUserId = scope === 'personal' ? admin.id : null

  const existing = await prisma.contact.findFirst({
    where: {
      email: payload.email,
      scope,
      ownerUserId,
    },
  })

  const contact = existing
    ? await prisma.contact.update({
        where: { id: existing.id },
        data: {
          displayName: payload.displayName,
          company: payload.company,
          notes: payload.notes,
          labelsJson: JSON.stringify(payload.labels),
          source: 'manual',
        },
      })
    : await prisma.contact.create({
        data: {
          ownerUserId,
          scope,
          email: payload.email,
          displayName: payload.displayName,
          company: payload.company,
          notes: payload.notes,
          labelsJson: JSON.stringify(payload.labels),
          source: 'manual',
        },
      })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: existing ? 'admin.contact.update' : 'admin.contact.create',
    targetType: 'contact',
    targetId: contact.id,
    metadata: {
      scope: contact.scope,
      email: contact.email,
    },
  })

  return { contact: serializeContact(contact) }
})
