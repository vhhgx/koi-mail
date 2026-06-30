import { auditAgentSuccess, getAgentAuthorizedMailboxAccountIds, getAgentDefaultAccountIds, getAgentDefaultSenderAccountIds, requireAgent } from '../../utils/agent-auth'
import { serializeAgentAccount } from '../../utils/real-mail'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const [accountIds, defaultAccountIds] = await Promise.all([
    getAgentAuthorizedMailboxAccountIds(agent.id),
    getAgentDefaultAccountIds(agent.id, 'canRead'),
  ])
  const defaultAccountIdSet = new Set(defaultAccountIds)
  const defaultSenderAccountIdSet = new Set(await getAgentDefaultSenderAccountIds(agent.id, 'canSend'))
  if (!accountIds.length) {
    throw createApiError(403, 'AGENT_MAILBOX_PERMISSION_REQUIRED', 'Agent 没有可用的邮箱授权', {
      permission: 'any',
    })
  }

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

  await auditAgentSuccess(event, agent, {
    action: 'agent.mailboxes.list',
    targetType: 'account',
    metadata: { count: permissions.length },
  })

  return {
    mailboxes: permissions.map((permission) => ({
      account: serializeAgentAccount(permission.account),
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
