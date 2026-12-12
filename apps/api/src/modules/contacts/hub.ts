import type Router from '@koa/router'
import { asRecord, deserializeStringArray } from '../../shared/request.js'
import { assertContactPermission } from './permissions.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { inferFolderRole } from '../sync/folders.js'
import { parseAddressList } from './import.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { serializeContact } from './serializer.js'

export function registerContactsHub(router: Router) {
  router.get('/api/contacts/hub', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')

    const savedContacts = await prisma.contact.findMany({
      where: {
        OR: [
          { scope: 'personal', ownerUserId: user.id },
          { scope: 'shared' },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }],
    })

    const statsMap = new Map<string, {
      email: string
      fromName: string | null
      receivedCount: number
      sentCount: number
      lastEmailAt: Date | null
    }>()

    if (!authorizedAccountIds || authorizedAccountIds.length > 0) {
      const emails = await prisma.email.findMany({
        where: {
          isDeleted: false,
          ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
        },
        orderBy: [{ date: 'desc' }],
        take: 1500,
        select: {
          fromAddress: true,
          fromName: true,
          to: true,
          folder: true,
          date: true,
        },
      })

      for (const email of emails) {
        const isSent = inferFolderRole(email.folder) === 'sent'
        if (!isSent && email.fromAddress) {
          const addr = email.fromAddress.trim().toLowerCase()
          if (addr && addr.includes('@')) {
            const entry = statsMap.get(addr) ?? { email: addr, fromName: null, receivedCount: 0, sentCount: 0, lastEmailAt: null }
            entry.receivedCount += 1
            if (!entry.fromName && email.fromName?.trim()) entry.fromName = email.fromName.trim()
            if (!entry.lastEmailAt || email.date > entry.lastEmailAt) entry.lastEmailAt = email.date
            statsMap.set(addr, entry)
          }
        } else if (isSent && email.to) {
          for (const parsed of parseAddressList(email.to)) {
            const addr = parsed.email.toLowerCase()
            const entry = statsMap.get(addr) ?? { email: addr, fromName: null, receivedCount: 0, sentCount: 0, lastEmailAt: null }
            entry.sentCount += 1
            if (!entry.fromName && parsed.displayName) entry.fromName = parsed.displayName
            if (!entry.lastEmailAt || email.date > entry.lastEmailAt) entry.lastEmailAt = email.date
            statsMap.set(addr, entry)
          }
        }
      }
    }

    const coveredEmails = new Set<string>()
    const hubItems: Array<Record<string, unknown>> = []

    for (const contact of savedContacts) {
      const primary = contact.email.toLowerCase()
      const aliases = deserializeStringArray(contact.aliasesJson).map((item) => item.toLowerCase())
      const allAddrs = [primary, ...aliases]
      allAddrs.forEach((addr) => coveredEmails.add(addr))

      let receivedCount = 0
      let sentCount = 0
      let lastEmailAt: Date | null = contact.lastSeenAt
      for (const addr of allAddrs) {
        const stat = statsMap.get(addr)
        if (!stat) continue
        receivedCount += stat.receivedCount
        sentCount += stat.sentCount
        if (stat.lastEmailAt && (!lastEmailAt || stat.lastEmailAt > lastEmailAt)) {
          lastEmailAt = stat.lastEmailAt
        }
      }

      hubItems.push({
        ...serializeContact(contact),
        saved: true,
        receivedCount,
        sentCount,
        emailCount: receivedCount + sentCount,
        lastEmailAt,
      })
    }

    for (const [addr, stat] of statsMap.entries()) {
      if (coveredEmails.has(addr)) continue
      hubItems.push({
        id: `discovered:${addr}`,
        ownerUserId: user.id,
        scope: 'personal',
        email: addr,
        displayName: stat.fromName,
        alias: null,
        avatar: null,
        company: null,
        notes: null,
        labels: [],
        aliases: [],
        isBlocked: false,
        source: 'history',
        saved: false,
        receivedCount: stat.receivedCount,
        sentCount: stat.sentCount,
        emailCount: stat.receivedCount + stat.sentCount,
        lastEmailAt: stat.lastEmailAt,
        lastSeenAt: stat.lastEmailAt,
        createdAt: stat.lastEmailAt ?? new Date(),
        updatedAt: stat.lastEmailAt ?? new Date(),
      })
    }

    hubItems.sort((a, b) => {
      const timeA = a.lastEmailAt ? new Date(String(a.lastEmailAt)).getTime() : 0
      const timeB = b.lastEmailAt ? new Date(String(b.lastEmailAt)).getTime() : 0
      return (Number(b.emailCount) - Number(a.emailCount)) || (timeB - timeA)
    })

    ctx.body = { contacts: hubItems }
  })

  router.post('/api/contacts/hub/save', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const id = typeof body.id === 'string' && !body.id.startsWith('discovered:') ? body.id.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!email || !email.includes('@')) throw createHttpError(400, '请输入有效的邮箱地址', 'CONTACT_EMAIL_INVALID')

    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() || null : null
    const alias = typeof body.alias === 'string' ? body.alias.trim() || null : null
    const avatar = typeof body.avatar === 'string' ? body.avatar.trim() || null : null
    const company = typeof body.company === 'string' ? body.company.trim() || null : null
    const notes = typeof body.notes === 'string' ? body.notes.trim() || null : null
    const isBlocked = typeof body.isBlocked === 'boolean' ? body.isBlocked : false
    const preferredLanguage = typeof body.preferredLanguage === 'string' ? body.preferredLanguage.trim().slice(0, 40) || null : null
    const autoTranslateIncoming = typeof body.autoTranslateIncoming === 'boolean' ? body.autoTranslateIncoming : false
    const autoTranslateReply = typeof body.autoTranslateReply === 'boolean' ? body.autoTranslateReply : false
    const autoExtractTasks = typeof body.autoExtractTasks === 'boolean' ? body.autoExtractTasks : false
    const preSendGuard = typeof body.preSendGuard === 'boolean' ? body.preSendGuard : false
    const aliases = Array.isArray(body.aliases)
      ? [...new Set(body.aliases.filter((item): item is string => typeof item === 'string' && item.includes('@')).map((item) => item.trim().toLowerCase()).filter((item) => item !== email))]
      : []

    let existing = id ? await prisma.contact.findUnique({ where: { id } }) : null
    if (!existing) {
      existing = await prisma.contact.findFirst({
        where: { email, scope: 'personal', ownerUserId: user.id },
      })
    }

    if (existing) {
      assertContactPermission(existing, user)
      const previous = serializeContact(existing)
      const updated = await prisma.contact.update({
        where: { id: existing.id },
        data: {
          displayName,
          alias,
          avatar,
          company,
          notes,
          aliasesJson: JSON.stringify(aliases),
          isBlocked,
          preferredLanguage,
          autoTranslateIncoming,
          autoTranslateReply,
          autoExtractTasks,
          preSendGuard,
        },
      })
      ctx.body = { contact: serializeContact(updated), previous, created: false }
      return
    }

    const created = await prisma.contact.create({
      data: {
        ownerUserId: user.id,
        scope: 'personal',
        email,
        displayName,
        alias,
        avatar,
        company,
        notes,
        aliasesJson: JSON.stringify(aliases),
        isBlocked,
        preferredLanguage,
        autoTranslateIncoming,
        autoTranslateReply,
        autoExtractTasks,
        preSendGuard,
        source: 'manual',
      },
    })
    ctx.body = { contact: serializeContact(created), previous: null, created: true }
  })

  router.post('/api/contacts/hub/merge', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : ''
    const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim() : ''
    const sourceEmail = typeof body.sourceEmail === 'string' ? body.sourceEmail.trim().toLowerCase() : ''

    if (!targetId) throw createHttpError(400, '目标联系人不能为空', 'CONTACT_MERGE_TARGET_REQUIRED')
    const target = await prisma.contact.findUnique({ where: { id: targetId } })
    if (!target) throw createHttpError(404, '目标联系人不存在', 'CONTACT_NOT_FOUND')
    assertContactPermission(target, user)

    let sourceRecord = sourceId && !sourceId.startsWith('discovered:')
      ? await prisma.contact.findUnique({ where: { id: sourceId } })
      : null
    if (sourceRecord) {
      assertContactPermission(sourceRecord, user)
      if (sourceRecord.id === target.id) {
        throw createHttpError(400, '不能合并同一个联系人', 'CONTACT_MERGE_SELF')
      }
    }

    const mergeEmail = sourceRecord?.email.toLowerCase() || sourceEmail
    if (!mergeEmail || mergeEmail === target.email.toLowerCase()) {
      throw createHttpError(400, '请选择不同的联系人进行合并', 'CONTACT_MERGE_INVALID')
    }

    const beforeTarget = serializeContact(target)
    const beforeSource = sourceRecord ? serializeContact(sourceRecord) : null
    const nextAliases = [...new Set([
      ...deserializeStringArray(target.aliasesJson).map((item) => item.toLowerCase()),
      mergeEmail,
      ...(sourceRecord ? deserializeStringArray(sourceRecord.aliasesJson).map((item) => item.toLowerCase()) : []),
    ].filter((item) => item && item !== target.email.toLowerCase()))]

    const mergedNotes = [target.notes, sourceRecord?.notes].filter(Boolean).join('\n') || null
    const updatedTarget = await prisma.contact.update({
      where: { id: target.id },
      data: {
        aliasesJson: JSON.stringify(nextAliases),
        notes: mergedNotes,
        displayName: target.displayName || sourceRecord?.displayName || null,
        company: target.company || sourceRecord?.company || null,
      },
    })

    if (sourceRecord) {
      await prisma.contact.delete({ where: { id: sourceRecord.id } })
    }

    ctx.body = {
      contact: serializeContact(updatedTarget),
      undoSnapshot: {
        action: 'merge',
        beforeTarget,
        beforeSource,
      },
    }
  })

  router.post('/api/contacts/hub/restore', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'create' && typeof body.contactId === 'string') {
      const record = await prisma.contact.findUnique({ where: { id: body.contactId } })
      if (record) {
        assertContactPermission(record, user)
        await prisma.contact.delete({ where: { id: record.id } })
      }
      ctx.body = { ok: true }
      return
    }

    if ((action === 'update' || action === 'delete') && body.before && typeof body.before === 'object') {
      const prev = body.before as Record<string, unknown>
      const email = String(prev.email || '').trim().toLowerCase()
      const id = typeof prev.id === 'string' ? prev.id : ''
      const data = {
        displayName: typeof prev.displayName === 'string' ? prev.displayName : null,
        alias: typeof prev.alias === 'string' ? prev.alias : null,
        avatar: typeof prev.avatar === 'string' ? prev.avatar : null,
        company: typeof prev.company === 'string' ? prev.company : null,
        notes: typeof prev.notes === 'string' ? prev.notes : null,
        aliasesJson: JSON.stringify(Array.isArray(prev.aliases) ? prev.aliases : []),
        isBlocked: Boolean(prev.isBlocked),
      }
      const existing = id ? await prisma.contact.findUnique({ where: { id } }) : null
      if (existing) {
        assertContactPermission(existing, user)
        await prisma.contact.update({ where: { id: existing.id }, data })
      } else if (email) {
        await prisma.contact.create({
          data: {
            ownerUserId: user.id,
            scope: 'personal',
            email,
            ...data,
            source: 'manual',
          },
        })
      }
      ctx.body = { ok: true }
      return
    }

    if (action === 'merge' && body.beforeTarget && typeof body.beforeTarget === 'object') {
      const prevTarget = body.beforeTarget as Record<string, unknown>
      if (typeof prevTarget.id === 'string') {
        const target = await prisma.contact.findUnique({ where: { id: prevTarget.id } })
        if (target) {
          assertContactPermission(target, user)
          await prisma.contact.update({
            where: { id: target.id },
            data: {
              displayName: typeof prevTarget.displayName === 'string' ? prevTarget.displayName : null,
              alias: typeof prevTarget.alias === 'string' ? prevTarget.alias : null,
              avatar: typeof prevTarget.avatar === 'string' ? prevTarget.avatar : null,
              company: typeof prevTarget.company === 'string' ? prevTarget.company : null,
              notes: typeof prevTarget.notes === 'string' ? prevTarget.notes : null,
              aliasesJson: JSON.stringify(Array.isArray(prevTarget.aliases) ? prevTarget.aliases : []),
              isBlocked: Boolean(prevTarget.isBlocked),
            },
          })
        }
      }
      if (body.beforeSource && typeof body.beforeSource === 'object') {
        const prevSource = body.beforeSource as Record<string, unknown>
        const sourceEmail = String(prevSource.email || '').trim().toLowerCase()
        if (sourceEmail) {
          await prisma.contact.upsert({
            where: {
              ownerUserId_email_scope: {
                ownerUserId: user.id,
                email: sourceEmail,
                scope: 'personal',
              },
            },
            create: {
              ownerUserId: user.id,
              scope: 'personal',
              email: sourceEmail,
              displayName: typeof prevSource.displayName === 'string' ? prevSource.displayName : null,
              alias: typeof prevSource.alias === 'string' ? prevSource.alias : null,
              avatar: typeof prevSource.avatar === 'string' ? prevSource.avatar : null,
              company: typeof prevSource.company === 'string' ? prevSource.company : null,
              notes: typeof prevSource.notes === 'string' ? prevSource.notes : null,
              aliasesJson: JSON.stringify(Array.isArray(prevSource.aliases) ? prevSource.aliases : []),
              isBlocked: Boolean(prevSource.isBlocked),
              source: 'manual',
            },
            update: {},
          })
        }
      }
      ctx.body = { ok: true }
      return
    }

    throw createHttpError(400, '无效的撤销快照', 'CONTACT_RESTORE_INVALID')
  })

  router.get('/api/contacts/export', async (ctx) => {
    const user = await requireUser(ctx)
    const format = ctx.query.format === 'vcf' ? 'vcf' : 'csv'
    const contacts = await prisma.contact.findMany({
      where: {
        OR: [
          { scope: 'personal', ownerUserId: user.id },
          { scope: 'shared' },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }],
    })

    if (format === 'vcf') {
      const vcf = contacts.map((contact) => {
        const name = contact.alias || contact.displayName || contact.email
        const aliases = deserializeStringArray(contact.aliasesJson)
        return [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${name}`,
          `EMAIL:${contact.email}`,
          ...aliases.map((item) => `EMAIL:${item}`),
          ...(contact.company ? [`ORG:${contact.company}`] : []),
          ...(contact.notes ? [`NOTE:${contact.notes.replace(/\r?\n/g, '\\n')}`] : []),
          'END:VCARD',
        ].join('\r\n')
      }).join('\r\n')
      ctx.set('Content-Type', 'text/vcard; charset=utf-8')
      ctx.set('Content-Disposition', 'attachment; filename="koi-contacts.vcf"')
      ctx.body = vcf
      return
    }

    const escapeCsv = (val: string | null | undefined) => `"${String(val || '').replace(/"/g, '""')}"`
    const header = ['Email', 'DisplayName', 'Alias', 'Company', 'Notes', 'Aliases', 'Blocked'].join(',')
    const lines = contacts.map((contact) => [
      escapeCsv(contact.email),
      escapeCsv(contact.displayName),
      escapeCsv(contact.alias),
      escapeCsv(contact.company),
      escapeCsv(contact.notes),
      escapeCsv(deserializeStringArray(contact.aliasesJson).join('; ')),
      contact.isBlocked ? 'true' : 'false',
    ].join(','))
    ctx.set('Content-Type', 'text/csv; charset=utf-8')
    ctx.set('Content-Disposition', 'attachment; filename="koi-contacts.csv"')
    ctx.body = `\uFEFF${[header, ...lines].join('\r\n')}`
  })
}
