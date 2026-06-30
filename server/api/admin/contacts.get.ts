import { auditSuccess } from '../../utils/audit'
import { requireAdmin } from '../../utils/auth'
import { normalizeContactSearchQuery } from '../../utils/contact-validation'
import { serializeContact } from '../../utils/contacts'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const query = normalizeContactSearchQuery(getQuery(event))

  const contacts = await prisma.contact.findMany({
    where: {
      ...(query.scope !== 'all' ? { scope: query.scope } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q } },
              { displayName: { contains: query.q } },
              { company: { contains: query.q } },
            ],
          }
        : {}),
    },
    orderBy: [
      { scope: 'asc' },
      { updatedAt: 'desc' },
    ],
    take: query.take,
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.contacts.list',
    targetType: 'contact',
    metadata: {
      scope: query.scope,
      count: contacts.length,
    },
  })

  return {
    contacts: contacts.map(serializeContact),
  }
})
