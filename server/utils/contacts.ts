import type { Contact } from '@prisma/client'
import { prisma } from './prisma'
import { getAuthorizedAccountIds, type AuthUser } from './auth'

type ParsedAddress = {
  email: string
  displayName: string | null
}

export function serializeContact(contact: Contact) {
  return {
    id: contact.id,
    ownerUserId: contact.ownerUserId,
    scope: contact.scope,
    email: contact.email,
    displayName: contact.displayName,
    company: contact.company,
    notes: contact.notes,
    labels: deserializeLabels(contact.labelsJson),
    source: contact.source,
    lastSeenAt: contact.lastSeenAt,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  }
}

export async function importContactsFromHistory(user: AuthUser) {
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
    select: {
      fromName: true,
      fromAddress: true,
      to: true,
      cc: true,
      date: true,
    },
  })

  const contacts = new Map<string, ParsedAddress & { lastSeenAt: Date }>()
  for (const email of emails) {
    addContact(contacts, {
      email: email.fromAddress,
      displayName: email.fromName,
    }, email.date)
    for (const address of parseAddressList(email.to)) {
      addContact(contacts, address, email.date)
    }
    for (const address of parseAddressList(email.cc)) {
      addContact(contacts, address, email.date)
    }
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

  return value
    .split(/[,;]/)
    .map((part) => parseAddress(part))
    .filter((address): address is ParsedAddress => Boolean(address))
}

function addContact(
  contacts: Map<string, ParsedAddress & { lastSeenAt: Date }>,
  address: ParsedAddress,
  lastSeenAt: Date,
) {
  const normalized = normalizeEmail(address.email)
  if (!normalized) return

  const existing = contacts.get(normalized)
  if (!existing || existing.lastSeenAt < lastSeenAt) {
    contacts.set(normalized, {
      email: normalized,
      displayName: address.displayName,
      lastSeenAt,
    })
  }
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
  if (!emailMatch) return null

  return {
    displayName: null,
    email: emailMatch[0],
  }
}

function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return ''
  return email
}

function cleanDisplayName(value: string) {
  const name = value.trim().replace(/^["']|["']$/g, '').trim()
  return name || null
}

function deserializeLabels(value: string) {
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}
