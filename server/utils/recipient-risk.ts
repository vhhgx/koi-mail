import { prisma } from './prisma.js'

type RecipientFields = {
  to?: string | null
  cc?: string | null
  bcc?: string | null
}

export async function findNewRecipientDomains(accountId: string, recipients: RecipientFields) {
  const requestedDomains = extractRecipientDomains(recipients)
  if (!requestedDomains.length) return []

  const history = await prisma.sentMessage.findMany({
    where: {
      accountId,
      status: { in: ['sent', 'sent-local'] },
    },
    orderBy: { sentAt: 'desc' },
    take: 2000,
    select: { to: true, cc: true, bcc: true },
  })
  const knownDomains = new Set(history.flatMap(extractRecipientDomains))
  return requestedDomains.filter((domain) => !knownDomains.has(domain))
}

export function extractRecipientDomains(recipients: RecipientFields) {
  const domains = new Set<string>()
  for (const value of [recipients.to, recipients.cc, recipients.bcc]) {
    if (!value) continue
    for (const match of value.matchAll(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@([A-Z0-9.-]+\.[A-Z]{2,})/gi)) {
      const domain = match[1]?.toLowerCase().replace(/\.+$/, '')
      if (domain) domains.add(domain)
    }
  }
  return [...domains].sort()
}
