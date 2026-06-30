import { prisma } from '../utils/prisma'
import { serializeAccount } from '../utils/real-mail'
import { getAuthorizedAccountIds, requireUser } from '../utils/auth'
import { getCachedSystemSettings } from '../utils/system-settings'

type PermissionFlags = {
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

type AccountAccessSource = {
  type: 'admin' | 'direct' | 'group'
  label: string
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const authorizedAccountIds = await getAuthorizedAccountIds(user)
  const settings = getCachedSystemSettings()

  const accounts = await prisma.account.findMany({
    where: authorizedAccountIds ? { id: { in: authorizedAccountIds } } : {},
    orderBy: { createdAt: 'asc' },
  })

  const accessByAccountId = user.role === 'admin'
    ? new Map<string, ReturnType<typeof buildAdminAccess>>()
    : await getUserAccessByAccountId(user.id, settings.allowUserSend)

  const agentAuthorizationsByAccountId = user.role === 'admin'
    ? await getAgentAuthorizationsByAccountId(accounts.map((account) => account.id))
    : new Map<string, AgentAuthorizationSummary[]>()

  const accountStats = await Promise.all(
    accounts.map(async (account) => ({
      ...serializeAccount(account),
      access: accessByAccountId.get(account.id) ?? buildAdminAccess(),
      agentAuthorizations: agentAuthorizationsByAccountId.get(account.id) ?? [],
      unreadCount: await prisma.email.count({
        where: {
          accountId: account.id,
          isDeleted: false,
          isRead: false,
        },
      }),
      totalCount: await prisma.email.count({
        where: {
          accountId: account.id,
          isDeleted: false,
        },
      }),
    })),
  )

  return {
    accounts: accountStats,
  }
})

function buildAdminAccess() {
  return {
    role: 'admin' as const,
    isShared: false,
    canRead: true,
    canWrite: true,
    canSend: true,
    canDelete: true,
    canDownloadAttachments: true,
    sources: [{
      type: 'admin' as const,
      label: '管理员默认权限',
      canRead: true,
      canWrite: true,
      canSend: true,
    }],
  }
}

async function getAgentAuthorizationsByAccountId(accountIds: string[]) {
  if (!accountIds.length) {
    return new Map<string, AgentAuthorizationSummary[]>()
  }

  const permissions = await prisma.agentMailboxPermission.findMany({
    where: { accountId: { in: accountIds } },
    orderBy: { createdAt: 'desc' },
  })

  const agentApps = await prisma.agentApp.findMany({
    where: { id: { in: [...new Set(permissions.map((permission) => permission.agentAppId))] } },
    include: {
      createdBy: { select: { email: true, displayName: true } },
      credentials: {
        where: { status: 'active' },
        select: { type: true, lastUsedAt: true, lastUsedIp: true },
        orderBy: { lastUsedAt: 'desc' },
      },
    },
  })
  const agentById = new Map(agentApps.map((agentApp) => [agentApp.id, agentApp]))

  const byAccountId = new Map<string, AgentAuthorizationSummary[]>()
  for (const permission of permissions) {
    const agentApp = agentById.get(permission.agentAppId)
    if (!agentApp) continue
    const list = byAccountId.get(permission.accountId) ?? []
    list.push(serializeAgentAuthorization(permission, agentApp))
    byAccountId.set(permission.accountId, list)
  }
  return byAccountId
}

type AgentAuthorizationSummary = ReturnType<typeof serializeAgentAuthorization>

function serializeAgentAuthorization(permission: {
  id: string
  agentAppId: string
  createdAt: Date
  canRead: boolean
  canWrite: boolean
  canSend: boolean
  canDelete: boolean
  canDownloadAttachments: boolean
  isDefaultSender: boolean
}, agentApp: {
  name: string
  status: string
  createdBy: { email: string, displayName: string | null } | null
  credentials: Array<{ type: string, lastUsedAt: Date | null, lastUsedIp: string | null }>
}) {
  const latestCredential = agentApp.credentials[0] ?? null
  const hasCliCredential = agentApp.credentials.some((credential) => credential.type === 'cli_device')
  return {
    id: permission.id,
    agentAppId: permission.agentAppId,
    agentName: agentApp.name,
    agentStatus: agentApp.status,
    source: hasCliCredential
      ? 'CLI 设备授权'
      : agentApp.createdBy
        ? `用户授权：${agentApp.createdBy.displayName || agentApp.createdBy.email}`
        : '管理员授权',
    createdAt: permission.createdAt.toISOString(),
    lastUsedAt: latestCredential?.lastUsedAt?.toISOString() ?? null,
    lastUsedIp: latestCredential?.lastUsedIp ?? null,
    canRead: permission.canRead,
    canWrite: permission.canWrite,
    canSend: permission.canSend,
    canDelete: permission.canDelete,
    canDownloadAttachments: permission.canDownloadAttachments,
    isDefaultSender: permission.isDefaultSender,
  }
}

async function getUserAccessByAccountId(userId: string, allowUserSend: boolean) {
  const [directPermissions, groupPermissions] = await Promise.all([
    prisma.userMailboxPermission.findMany({
      where: { userId },
      select: {
        accountId: true,
        canRead: true,
        canWrite: true,
        canSend: true,
      },
    }),
    prisma.userGroupMailboxPermission.findMany({
      where: {
        group: {
          status: 'active',
          members: {
            some: { userId },
          },
        },
      },
      select: {
        accountId: true,
        canRead: true,
        canWrite: true,
        canSend: true,
        group: {
          select: {
            name: true,
          },
        },
      },
    }),
  ])

  const sourcesByAccountId = new Map<string, AccountAccessSource[]>()

  for (const permission of directPermissions) {
    addAccessSource(sourcesByAccountId, permission.accountId, {
      type: 'direct',
      label: '直接授权',
      canRead: permission.canRead,
      canWrite: permission.canWrite,
      canSend: permission.canSend,
    })
  }

  for (const permission of groupPermissions) {
    addAccessSource(sourcesByAccountId, permission.accountId, {
      type: 'group',
      label: `用户组：${permission.group.name}`,
      canRead: permission.canRead,
      canWrite: permission.canWrite,
      canSend: permission.canSend,
    })
  }

  const accessByAccountId = new Map<string, ReturnType<typeof buildSharedAccess>>()
  for (const [accountId, sources] of sourcesByAccountId.entries()) {
    accessByAccountId.set(accountId, buildSharedAccess(sources, allowUserSend))
  }

  return accessByAccountId
}

function addAccessSource(
  map: Map<string, AccountAccessSource[]>,
  accountId: string,
  source: AccountAccessSource,
) {
  const current = map.get(accountId) ?? []
  current.push(source)
  map.set(accountId, current)
}

function buildSharedAccess(sources: AccountAccessSource[], allowUserSend: boolean) {
  const effective = sources.reduce<PermissionFlags>((merged, source) => ({
    canRead: merged.canRead || source.canRead,
    canWrite: merged.canWrite || source.canWrite,
    canSend: merged.canSend || source.canSend,
  }), { canRead: false, canWrite: false, canSend: false })

  const canSend = effective.canSend && allowUserSend

  return {
    role: 'shared' as const,
    isShared: true,
    canRead: effective.canRead,
    canWrite: effective.canWrite,
    canSend,
    canDelete: effective.canWrite,
    canDownloadAttachments: effective.canRead,
    sources,
  }
}
