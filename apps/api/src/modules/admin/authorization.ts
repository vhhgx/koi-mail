export function serializeManagedUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    permissions: (user.mailboxPermissions ?? []).map((permission: any) => ({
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
    groups: (user.groupMemberships ?? []).map((membership: any) => ({
      id: membership.group.id,
      name: membership.group.name,
      roleTemplate: membership.group.roleTemplate,
      status: membership.group.status,
      permissions: (membership.group.permissions ?? []).map((permission: any) => ({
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

export function serializeUserGroup(group: any) {
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    roleTemplate: group.roleTemplate,
    status: group.status,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
    members: (group.members ?? []).map((member: any) => ({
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
    permissions: (group.permissions ?? []).map((permission: any) => ({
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

export function buildAuthorizationOverview(users: any[], accounts: any[], groups: any[]) {
  const usersByAccount = new Map<string, any[]>()
  const usersView = users.map((user) => {
    const accountAccess = accounts.map((account) => {
      const access = summarizeUserAccountAccess(user, account.id)
      if (access.effective.canRead || access.effective.canWrite || access.effective.canSend || user.role === 'admin') {
        const existing = usersByAccount.get(account.id) ?? []
        existing.push({
          ...access,
          user: summarizeManagedUser(user),
        })
        usersByAccount.set(account.id, existing)
      }
      return { account, ...access }
    })

    return {
      user: summarizeManagedUser(user),
      accountAccess,
    }
  })

  const accountsView = accounts.map((account) => ({
    account,
    users: usersByAccount.get(account.id) ?? [],
    groups: groups
      .map((group) => {
        const permission = (group.permissions ?? []).find((item: any) => item.accountId === account.id)
        if (!permission) return null
        return {
          group: {
            id: group.id,
            name: group.name,
            status: group.status,
            roleTemplate: group.roleTemplate,
          },
          permission: permissionFlags(permission),
          members: (group.members ?? []).map((member: any) => ({
            id: member.user.id,
            email: member.user.email,
            displayName: member.user.displayName,
            role: member.user.role,
            status: member.user.status,
          })),
        }
      })
      .filter(Boolean),
  }))

  return { users: usersView, accounts: accountsView }
}

function summarizeManagedUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
  }
}

function summarizeUserAccountAccess(user: any, accountId: string) {
  const sources: Array<{
    source: string
    label: string
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    groupId?: string
    groupName?: string
    groupStatus?: string
  }> = []

  if (user.role === 'admin') {
    sources.push({
      source: 'admin',
      label: '管理员默认权限',
      canRead: true,
      canWrite: true,
      canSend: true,
    })
  }

  const direct = (user.mailboxPermissions ?? []).find((permission: any) => permission.accountId === accountId)
  if (direct) {
    sources.push({
      source: 'direct',
      label: '直接授权',
      ...permissionFlags(direct),
    })
  }

  for (const membership of user.groupMemberships ?? []) {
    const permission = (membership.group.permissions ?? []).find((item: any) => item.accountId === accountId)
    if (!permission) continue
    sources.push({
      source: 'group',
      label: membership.group.status === 'active'
        ? `用户组：${membership.group.name}`
        : `用户组已禁用：${membership.group.name}`,
      groupId: membership.group.id,
      groupName: membership.group.name,
      groupStatus: membership.group.status,
      ...permissionFlags(membership.group.status === 'active'
        ? permission
        : { canRead: false, canWrite: false, canSend: false }),
    })
  }

  return {
    effective: mergePermissionSources(sources),
    sources,
  }
}

function permissionFlags(value: { canRead: boolean, canWrite: boolean, canSend: boolean }) {
  return {
    canRead: value.canRead,
    canWrite: value.canWrite,
    canSend: value.canSend,
  }
}

function mergePermissionSources(sources: Array<{ canRead: boolean, canWrite: boolean, canSend: boolean }>) {
  return sources.reduce((merged, source) => ({
    canRead: merged.canRead || source.canRead,
    canWrite: merged.canWrite || source.canWrite,
    canSend: merged.canSend || source.canSend,
  }), { canRead: false, canWrite: false, canSend: false })
}
