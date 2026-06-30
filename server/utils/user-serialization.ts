import type { UserMailboxPermission } from '@prisma/client'

type UserRecord = {
  id: string
  email: string
  displayName: string | null
  role: string
  status: string
  createdAt: Date
  updatedAt: Date
  mailboxPermissions?: Array<UserMailboxPermission & {
    account?: {
      id: string
      email: string
      provider: string
      displayName: string | null
    }
  }>
  groupMemberships?: Array<{
    group: {
      id: string
      name: string
      roleTemplate: string | null
      status: string
      permissions: Array<{
        accountId: string
        canRead: boolean
        canWrite: boolean
        canSend: boolean
        account?: {
          id: string
          email: string
          provider: string
          displayName: string | null
        } | null
      }>
    }
  }>
}

export function serializeManagedUser(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    permissions: (user.mailboxPermissions ?? []).map((permission) => ({
      id: permission.id,
      accountId: permission.accountId,
      canRead: permission.canRead,
      canWrite: permission.canWrite,
      canSend: permission.canSend,
      account: permission.account
        ? {
            id: permission.account.id,
            email: permission.account.email,
            provider: permission.account.provider,
            displayName: permission.account.displayName,
          }
        : null,
    })),
    groups: (user.groupMemberships ?? []).map((membership) => ({
      id: membership.group.id,
      name: membership.group.name,
      roleTemplate: membership.group.roleTemplate,
      status: membership.group.status,
      permissions: membership.group.permissions.map((permission) => ({
        accountId: permission.accountId,
        canRead: permission.canRead,
        canWrite: permission.canWrite,
        canSend: permission.canSend,
        source: 'group',
        account: permission.account
          ? {
              id: permission.account.id,
              email: permission.account.email,
              provider: permission.account.provider,
              displayName: permission.account.displayName,
            }
          : null,
      })),
    })),
  }
}
