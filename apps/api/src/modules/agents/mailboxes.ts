import type Router from '@koa/router'
import {
  agentMailboxScope,
  getAgentAuthorizedMailboxAccountIdsLocal,
  getAgentDefaultAccountIdsLocal,
  getAgentDefaultSenderAccountIdsLocal,
} from './permissions.js'
import { auditAgentSuccessLocal } from './audit.js'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAgent } from './auth.js'
import { serializeAgentAccountLocal } from './mailbox-serializer.js'

export function registerAgentsMailboxes(router: Router) {
  router.get('/api/agent/me', async (ctx) => {
    const agent = await requireAgent(ctx)
    const permissions = await prisma.agentMailboxPermission.findMany({
      where: { agentAppId: agent.id, account: await agentMailboxScope(agent.id) },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true, status: true },
        },
      },
    })

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.me',
      targetType: 'agentApp',
      targetId: agent.id,
    })

    ctx.body = { agent, permissions }
  })

  router.get('/api/agent/mailboxes', async (ctx) => {
    const agent = await requireAgent(ctx)
    const [accountIds, defaultAccountIds, defaultSenderAccountIds] = await Promise.all([
      getAgentAuthorizedMailboxAccountIdsLocal(agent.id),
      getAgentDefaultAccountIdsLocal(agent.id, 'canRead'),
      getAgentDefaultSenderAccountIdsLocal(agent.id, 'canSend'),
    ])
    if (!accountIds.length) {
      throw createHttpError(403, 'Agent 没有可用的邮箱授权', 'AGENT_MAILBOX_PERMISSION_REQUIRED', { permission: 'any' })
    }

    const defaultAccountIdSet = new Set(defaultAccountIds)
    const defaultSenderAccountIdSet = new Set(defaultSenderAccountIds)
    const permissions = await prisma.agentMailboxPermission.findMany({
      where: {
        agentAppId: agent.id,
        accountId: { in: accountIds },
      },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true, status: true, isAgentDedicated: true, defaultAgentAppId: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    })

    await auditAgentSuccessLocal(ctx, agent, {
      action: 'agent.mailboxes.list',
      targetType: 'account',
      metadata: { count: permissions.length },
    })

    ctx.body = {
      mailboxes: permissions.map((permission) => ({
        account: serializeAgentAccountLocal(permission.account),
        isDefaultForAgent: defaultAccountIdSet.has(permission.accountId),
        isDefaultSender: defaultSenderAccountIdSet.has(permission.accountId),
        isAgentDedicated: permission.account.isAgentDedicated,
        permission: {
          canRead: permission.canRead,
          canWrite: permission.canWrite,
          canSend: permission.canSend,
          canDelete: permission.canDelete,
          canDownloadAttachments: permission.canDownloadAttachments,
        },
      })),
    }
  })
}
