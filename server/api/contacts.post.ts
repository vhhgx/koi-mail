import { auditSuccess } from '../utils/audit'
import { requireUser } from '../utils/auth'
import { normalizeContactPayload } from '../utils/contact-validation'
import { serializeContact } from '../utils/contacts'
import { prisma } from '../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const payload = normalizeContactPayload(await readBody(event), { allowScope: user.role === 'admin' })
  const scope = payload.scope === 'shared' && user.role === 'admin' ? 'shared' : 'personal'
  const ownerUserId = scope === 'personal' ? user.id : null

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
    actorId: user.id,
    actorEmail: user.email,
    action: existing ? 'contact.update' : 'contact.create',
    targetType: 'contact',
    targetId: contact.id,
    metadata: {
      scope: contact.scope,
      email: contact.email,
    },
  })

  return { contact: serializeContact(contact) }
})
