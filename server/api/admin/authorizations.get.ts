import { auditSuccess } from '../../utils/audit'
import { requireAdmin } from '../../utils/auth'
import { prisma } from '../../utils/prisma'

type PermissionFlags = {
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

type PermissionSource = PermissionFlags & {
  source: 'admin' | 'direct' | 'group'
  label: string
  groupId?: string
  groupName?: string
  groupStatus?: string
}

type AccountUserAccess = {
  user: ReturnType<typeof summarizeUser>
  effective: PermissionFlags
  sources: PermissionSource[]
  account: unknown
}

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)

  const [users, accounts, groups] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        mailboxPermissions: {
          include: {
            account: {
              select: { id: true, email: true, provider: true, displayName: true },
            },
          },
        },
        groupMemberships: {
          include: {
            group: {
              include: {
                permissions: {
                  include: {
                    account: {
                      select: { id: true, email: true, provider: true, displayName: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.account.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, email: true, provider: true, displayName: true, status: true },
    }),
    prisma.userGroup.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, email: true, displayName: true, role: true, status: true },
            },
          },
        },
        permissions: {
          include: {
            account: {
              select: { id: true, email: true, provider: true, displayName: true },
            },
          },
        },
      },
    }),
  ])

  const accountsById = new Map(accounts.map((account) => [account.id, account]))
  const usersByAccount = new Map<string, AccountUserAccess[]>()

  const usersView = users.map((user) => {
    const accountAccess = accounts.map((account) => {
      const access = summarizeUserAccountAccess(user, account.id)
      if (access.effective.canRead || access.effective.canWrite || access.effective.canSend || user.role === 'admin') {
        const existing = usersByAccount.get(account.id) ?? []
        existing.push({
          ...access,
          user: summarizeUser(user),
        })
        usersByAccount.set(account.id, existing)
      }
      return {
        account,
        ...access,
      }
    })

    return {
      user: summarizeUser(user),
      accountAccess,
    }
  })

  const accountsView = accounts.map((account) => ({
    account,
    users: usersByAccount.get(account.id) ?? [],
    groups: groups
      .map((group) => {
        const permission = group.permissions.find((item) => item.accountId === account.id)
        if (!permission) return null
        return {
          group: {
            id: group.id,
            name: group.name,
            status: group.status,
            roleTemplate: group.roleTemplate,
          },
          permission: flags(permission),
          members: group.members.map((member) => ({
            id: member.user.id,
            email: member.user.email,
            displayName: member.user.displayName,
            role: member.user.role,
            status: member.user.status,
          })),
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item)),
  }))

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.authorizationOverview.read',
    targetType: 'authorization',
    metadata: {
      users: users.length,
      accounts: accounts.length,
      groups: groups.length,
    },
  })

  return { users: usersView, accounts: accountsView }

  function summarizeUserAccountAccess(user: typeof users[number], accountId: string) {
    const sources: PermissionSource[] = []
    if (user.role === 'admin') {
      sources.push({
        source: 'admin',
        label: '管理员默认权限',
        canRead: true,
        canWrite: true,
        canSend: true,
      })
    }

    const direct = user.mailboxPermissions.find((permission) => permission.accountId === accountId)
    if (direct) {
      sources.push({
        source: 'direct',
        label: '直接授权',
        ...flags(direct),
      })
    }

    for (const membership of user.groupMemberships) {
      const permission = membership.group.permissions.find((item) => item.accountId === accountId)
      if (!permission) continue
      sources.push({
        source: 'group',
        label: membership.group.status === 'active'
          ? `用户组：${membership.group.name}`
          : `用户组已禁用：${membership.group.name}`,
        groupId: membership.group.id,
        groupName: membership.group.name,
        groupStatus: membership.group.status,
        ...flags(membership.group.status === 'active'
          ? permission
          : { canRead: false, canWrite: false, canSend: false }),
      })
    }

    return {
      effective: mergeSources(sources),
      sources,
      account: accountsById.get(accountId) ?? null,
    }
  }
})

function summarizeUser(user: {
  id: string
  email: string
  displayName: string | null
  role: string
  status: string
}) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
  }
}

function flags(value: PermissionFlags) {
  return {
    canRead: value.canRead,
    canWrite: value.canWrite,
    canSend: value.canSend,
  }
}

function mergeSources(sources: PermissionSource[]) {
  return sources.reduce<PermissionFlags>((merged, source) => ({
    canRead: merged.canRead || source.canRead,
    canWrite: merged.canWrite || source.canWrite,
    canSend: merged.canSend || source.canSend,
  }), { canRead: false, canWrite: false, canSend: false })
}
