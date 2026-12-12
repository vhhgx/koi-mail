import type Koa from 'koa'
import {
  getAgentAuthorizedMailboxAccountIdsLocal,
  getAgentDefaultAccountIdsLocal,
  getAgentDefaultSenderAccountIdsLocal,
} from '../../agents/permissions.js'
import { auditAgentSuccessLocal } from '../../agents/audit.js'
import { buildAgentSenderSelectionHint, serializeAgentAccountLocal } from '../../agents/mailbox-serializer.js'
import { createHttpError } from '../../../shared/errors.js'
import { prisma } from '../../../../../../server/utils/prisma.js'
import { type AgentIdentity } from '../../agents/types.js'

export async function mcpListMailboxes(ctx: Koa.Context, agent: AgentIdentity) {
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
    where: { agentAppId: agent.id, accountId: { in: accountIds } },
    include: {
      account: {
        select: { id: true, email: true, provider: true, displayName: true, status: true, isAgentDedicated: true, defaultAgentAppId: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  })

  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.list_mailboxes',
    targetType: 'account',
    metadata: { count: permissions.length },
  })

  const mailboxes = permissions.map((permission) => ({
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
  }))
  const senderSelection = buildAgentSenderSelectionHint(mailboxes)

  return {
    mailboxes,
    ...(senderSelection ? { senderSelection } : {}),
  }
}
