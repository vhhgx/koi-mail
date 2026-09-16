import type { User } from '@prisma/client'
import { prisma } from './prisma'

export type AuthUser = Pick<User, 'id' | 'email' | 'displayName' | 'role' | 'status'>

export type MailboxPermission = {
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

export async function getAuthorizedAccountIds(user: AuthUser, permission: keyof MailboxPermission = 'canRead') {
  if (user.role === 'admin') return null

  const [directPermissions, groupPermissions] = await Promise.all([
    prisma.userMailboxPermission.findMany({
      where: { userId: user.id, [permission]: true },
      select: { accountId: true },
    }),
    prisma.userGroupMailboxPermission.findMany({
      where: {
        [permission]: true,
        group: {
          status: 'active',
          members: { some: { userId: user.id } },
        },
      },
      select: { accountId: true },
    }),
  ])

  return [...new Set([
    ...directPermissions.map((item) => item.accountId),
    ...groupPermissions.map((item) => item.accountId),
  ])]
}
