import type { UserGroupMailboxPermission, UserGroupMember } from '@prisma/client'

type UserGroupRecord = {
  id: string
  name: string
  description: string | null
  roleTemplate: string | null
  status: string
  createdAt: Date
  updatedAt: Date
  members?: Array<UserGroupMember & {
    user?: {
      id: string
      email: string
      displayName: string | null
      role: string
      status: string
    }
  }>
  permissions?: Array<UserGroupMailboxPermission & {
    account?: {
      id: string
      email: string
      provider: string
      displayName: string | null
    }
  }>
}

export function serializeUserGroup(group: UserGroupRecord) {
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    roleTemplate: group.roleTemplate,
    status: group.status,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
    members: (group.members ?? []).map((member) => ({
      id: member.id,
      userId: member.userId,
      user: member.user
        ? {
            id: member.user.id,
            email: member.user.email,
            displayName: member.user.displayName,
            role: member.user.role,
            status: member.user.status,
          }
        : null,
    })),
    permissions: (group.permissions ?? []).map((permission) => ({
      id: permission.id,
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
  }
}
