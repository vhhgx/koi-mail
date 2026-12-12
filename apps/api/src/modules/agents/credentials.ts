import type Router from '@koa/router'
import { auditAgentSuccessLocal } from './audit.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAgent } from './auth.js'

export function registerAgentsCredentials(router: Router) {
  router.delete('/api/agent/credential', async (ctx) => {
    const agent = await requireAgent(ctx)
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

    await auditAgentSuccessLocal(ctx, agent, {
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

    ctx.body = { ok: true, credentialId: agent.credentialId }
  })
}
