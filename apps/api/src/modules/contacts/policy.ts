import type Router from '@koa/router'
import { asOptionalRecord, deserializeStringArray } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { serializeContact } from './serializer.js'

export function registerContactsPolicy(router: Router) {
  router.post('/api/contacts/policy-lookup', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const rawEmails = Array.isArray(body.emails)
      ? body.emails.filter((item): item is string => typeof item === 'string' && item.includes('@')).map((e) => e.trim().toLowerCase())
      : []
    if (!rawEmails.length) {
      ctx.body = { policies: [] }
      return
    }
    const contacts = await prisma.contact.findMany({
      where: {
        OR: [
          { scope: 'personal', ownerUserId: user.id },
          { scope: 'shared' },
        ],
      },
    })
    const matched = contacts.filter((contact) => {
      const all = [contact.email.toLowerCase(), ...deserializeStringArray(contact.aliasesJson).map((a) => a.toLowerCase())]
      return rawEmails.some((e) => all.includes(e))
    })
    ctx.body = { policies: matched.map(serializeContact) }
  })
}
