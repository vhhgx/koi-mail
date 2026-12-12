import { createHttpError } from '../../shared/errors.js'
import { mailboxScope } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { type AuthUser } from '../../shared/session.js'

export function adminAgentInclude(user: AuthUser) {
  return {
    credentials: {
      orderBy: { createdAt: 'desc' as const },
      select: {
        id: true,
        name: true,
        type: true,
        deviceName: true,
        status: true,
        expiresAt: true,
        lastUsedAt: true,
        lastUsedIp: true,
        createdAt: true,
        revokedAt: true,
      },
    },
    permissions: {
      where: { account: mailboxScope(user) },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    },
    _count: {
      select: { operations: true },
    },
  }
}

export async function assertAgentManagementAccess(agentAppId: string, user: AuthUser) {
  const foreign = await prisma.agentMailboxPermission.findFirst({
    where: { agentAppId, account: { ownerUserId: { not: user.id } } },
    select: { id: true },
  })
  if (foreign) throw createHttpError(403, '不能管理其他用户的个人邮箱授权', 'AGENT_FORBIDDEN')
}

export async function findAdminAgentOrThrow(id: string, user: AuthUser) {
  const agent = await prisma.agentApp.findUnique({
    where: { id },
    include: adminAgentInclude(user),
  })
  if (!agent) throw createHttpError(404, 'Agent 不存在', 'AGENT_NOT_FOUND')
  return agent
}
