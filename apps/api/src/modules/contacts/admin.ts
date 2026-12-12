import type Router from '@koa/router'
import { normalizeContactPayload, normalizeContactSearchQuery } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAdmin } from '../../shared/session.js'
import { serializeContact } from './serializer.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerContactsAdmin(router: Router) {
  router.get('/api/admin/contacts', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const query = normalizeContactSearchQuery(ctx.query)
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

    await writeAuditLog(ctx, {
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

    ctx.body = { contacts: contacts.map(serializeContact) }
  })

  router.post('/api/admin/contacts', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const payload = normalizeContactPayload(ctx.request.body, { allowScope: true })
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

    await writeAuditLog(ctx, {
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

    ctx.body = { contact: serializeContact(contact) }
  })
}
