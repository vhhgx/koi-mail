import { auditAgentSuccess, requireAgent } from '../../utils/agent-auth'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: { agentAppId: agent.id },
    include: {
      account: {
        select: { id: true, email: true, provider: true, displayName: true, status: true },
      },
    },
  })

  await auditAgentSuccess(event, agent, {
    action: 'agent.me',
    targetType: 'agentApp',
    targetId: agent.id,
  })

  return {
    agent,
    permissions,
  }
})
