import type { AuthUser } from './auth'
import { prisma } from './prisma'
import { getCachedSystemSettings } from './system-settings'

export type RemoteImagePreferenceScope = 'sender' | 'account'

export function buildRemoteImagePreferenceKey(scope: RemoteImagePreferenceScope, value: string) {
  return `${scope}:${value.trim().toLowerCase()}`
}

export async function shouldAutoLoadRemoteImages(user: AuthUser, email: {
  accountId: string
  fromAddress: string
}) {
  if (getCachedSystemSettings().remoteImageDefaultPolicy === 'allow') {
    return true
  }

  const senderKey = buildRemoteImagePreferenceKey('sender', email.fromAddress)
  const accountKey = buildRemoteImagePreferenceKey('account', email.accountId)
  const preference = await prisma.remoteImagePreference.findFirst({
    where: {
      userId: user.id,
      OR: [
        { key: senderKey },
        { key: accountKey },
      ],
    },
    select: { id: true },
  })

  return Boolean(preference)
}

export async function createRemoteImagePreference(userId: string, input: {
  scope: RemoteImagePreferenceScope
  accountId: string
  senderEmail: string
}) {
  const senderEmail = input.senderEmail.trim().toLowerCase()
  const key = input.scope === 'sender'
    ? buildRemoteImagePreferenceKey('sender', senderEmail)
    : buildRemoteImagePreferenceKey('account', input.accountId)

  return await prisma.remoteImagePreference.upsert({
    where: {
      userId_key: {
        userId,
        key,
      },
    },
    create: {
      userId,
      accountId: input.scope === 'account' ? input.accountId : null,
      senderEmail: input.scope === 'sender' ? senderEmail : null,
      scope: input.scope,
      key,
    },
    update: {
      accountId: input.scope === 'account' ? input.accountId : null,
      senderEmail: input.scope === 'sender' ? senderEmail : null,
      scope: input.scope,
    },
  })
}
