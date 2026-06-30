import { auditSuccess } from '../utils/audit'
import { requireUser } from '../utils/auth'
import { normalizeContactSearchQuery } from '../utils/contact-validation'
import { serializeContact } from '../utils/contacts'
import { prisma } from '../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = normalizeContactSearchQuery(getQuery(event))
  const scopeFilter = query.scope === 'personal'
    ? { ownerUserId: user.id, scope: 'personal' }
    : query.scope === 'shared'
      ? { scope: 'shared' }
      : {
          OR: [
            { ownerUserId: user.id, scope: 'personal' },
            { scope: 'shared' },
          ],
        }

  const contacts = await prisma.contact.findMany({
    where: {
      ...scopeFilter,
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
      { lastSeenAt: 'desc' },
      { updatedAt: 'desc' },
    ],
    take: query.take,
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'contacts.list',
    targetType: 'contact',
    metadata: {
      scope: query.scope,
      count: contacts.length,
      q: query.q ? true : undefined,
    },
  })

  return {
    contacts: contacts.map(serializeContact),
  }
})
