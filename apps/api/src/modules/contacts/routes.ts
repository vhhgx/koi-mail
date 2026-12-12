import type Router from '@koa/router'
import { assertContactPermission } from './permissions.js'
import { createHttpError } from '../../shared/errors.js'
import { importContactsFromHistoryLocal } from './import.js'
import { normalizeContactPatchPayload, normalizeContactPayload, normalizeContactSearchQuery } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { serializeContact } from './serializer.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerContactsRoutes(router: Router) {
  router.get('/api/contacts', async (ctx) => {
    const user = await requireUser(ctx)
    const query = normalizeContactSearchQuery(ctx.query)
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

    await writeAuditLog(ctx, {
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

    ctx.body = {
      contacts: contacts.map(serializeContact),
    }
  })

  router.post('/api/contacts', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeContactPayload(ctx.request.body, { allowScope: user.role === 'admin' })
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

    await writeAuditLog(ctx, {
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

    ctx.body = { contact: serializeContact(contact) }
  })

  router.patch('/api/contacts/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '联系人 ID 不能为空', 'CONTACT_ID_REQUIRED')
    }

    const existing = await prisma.contact.findUnique({ where: { id } })
    if (!existing) {
      throw createHttpError(404, '联系人不存在', 'CONTACT_NOT_FOUND')
    }
    assertContactPermission(existing, user)

    const payload = normalizeContactPatchPayload(ctx.request.body, { allowScope: user.role === 'admin' })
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

    await writeAuditLog(ctx, {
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

    ctx.body = { contact: serializeContact(contact) }
  })

  router.delete('/api/contacts/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '联系人 ID 不能为空', 'CONTACT_ID_REQUIRED')
    }

    const existing = await prisma.contact.findUnique({ where: { id } })
    if (!existing) {
      throw createHttpError(404, '联系人不存在', 'CONTACT_NOT_FOUND')
    }
    assertContactPermission(existing, user)

    await prisma.contact.delete({ where: { id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'contact.delete',
      targetType: 'contact',
      targetId: id,
      metadata: {
        scope: existing.scope,
        email: existing.email,
      },
    })

    ctx.body = { ok: true }
  })

  router.post('/api/contacts/import-history', async (ctx) => {
    const user = await requireUser(ctx)
    const result = await importContactsFromHistoryLocal(user)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'contacts.importHistory',
      targetType: 'contact',
      metadata: result,
    })
    ctx.body = result
  })
}
