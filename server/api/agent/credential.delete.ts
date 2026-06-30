import { auditAgentSuccess, requireAgent } from '../../utils/agent-auth'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)

  const credential = await prisma.agentCredential.findFirst({
    where: {
      id: agent.credentialId,
      agentAppId: agent.id,
    },
  })

  const revoked = await prisma.agentCredential.updateMany({
    where: {
      id: agent.credentialId,
      agentAppId: agent.id,
      status: 'active',
    },
    data: {
      status: 'revoked',
      revokedAt: new Date(),
    },
  })

  await auditAgentSuccess(event, agent, {
    action: 'agent.credential.revoke',
    targetType: 'agentCredential',
    targetId: agent.credentialId,
    metadata: {
      agentAppId: agent.id,
      credentialName: credential?.name,
      credentialType: credential?.type,
      deviceName: credential?.deviceName,
      previousStatus: credential?.status,
      revoked: revoked.count > 0,
      revokedBy: 'agent_self',
    },
  })

  return {
    ok: true,
    credentialId: agent.credentialId,
  }
})
