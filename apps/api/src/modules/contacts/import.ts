import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { type AuthUser } from '../../shared/session.js'

export async function importContactsFromHistoryLocal(user: AuthUser) {
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  if (authorizedAccountIds && !authorizedAccountIds.length) {
    return { imported: 0, scanned: 0 }
  }

  const emails = await prisma.email.findMany({
    where: {
      isDeleted: false,
      ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
    },
    orderBy: { date: 'desc' },
    take: 1000,
    select: { fromName: true, fromAddress: true, to: true, cc: true, date: true },
  })

  const contacts = new Map<string, { email: string, displayName: string | null, lastSeenAt: Date }>()
  for (const email of emails) {
    addParsedContact(contacts, { email: email.fromAddress, displayName: email.fromName }, email.date)
    for (const address of parseAddressList(email.to)) addParsedContact(contacts, address, email.date)
    for (const address of parseAddressList(email.cc)) addParsedContact(contacts, address, email.date)
  }

  let imported = 0
  for (const contact of contacts.values()) {
    await prisma.contact.upsert({
      where: {
        ownerUserId_email_scope: {
          ownerUserId: user.id,
          email: contact.email,
          scope: 'personal',
        },
      },
      create: {
        ownerUserId: user.id,
        scope: 'personal',
        email: contact.email,
        displayName: contact.displayName,
        source: 'history',
        lastSeenAt: contact.lastSeenAt,
      },
      update: {
        displayName: contact.displayName || undefined,
        lastSeenAt: contact.lastSeenAt,
        source: 'history',
      },
    })
    imported += 1
  }

  return { imported, scanned: emails.length }
}

export function parseAddressList(value?: string | null) {
  if (!value) return []
  return value.split(/[,;]/).map((part) => parseAddress(part)).filter((address): address is { email: string, displayName: string | null } => Boolean(address))
}

function parseAddress(value: string) {
  const text = value.trim()
  if (!text) return null
  const angleMatch = text.match(/^(.*?)<([^<>]+)>$/)
  if (angleMatch) {
    return {
      displayName: cleanDisplayName(angleMatch[1]),
      email: angleMatch[2].trim(),
    }
  }
  const emailMatch = text.match(/[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+/)
  return emailMatch ? { displayName: null, email: emailMatch[0] } : null
}

function addParsedContact(
  contacts: Map<string, { email: string, displayName: string | null, lastSeenAt: Date }>,
  address: { email: string, displayName: string | null },
  lastSeenAt: Date,
) {
  const normalized = normalizeContactHistoryEmail(address.email)
  if (!normalized) return
  const existing = contacts.get(normalized)
  if (!existing || existing.lastSeenAt < lastSeenAt) {
    contacts.set(normalized, { email: normalized, displayName: address.displayName, lastSeenAt })
  }
}

function normalizeContactHistoryEmail(value: string) {
  const email = value.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : ''
}

function cleanDisplayName(value: string) {
  const name = value.trim().replace(/^["']|["']$/g, '').trim()
  return name || null
}
