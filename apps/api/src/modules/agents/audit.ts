import type Koa from 'koa'
import { writeAuditLog } from '../../shared/audit.js'

export async function auditAgentSuccessLocal(ctx: Koa.Context, agent: { id: string, name: string, credentialId?: string | null }, input: {
  action: string
  targetType?: string
  targetId?: string
  accountId?: string | null
  metadata?: Record<string, unknown>
}) {
  await writeAuditLog(ctx, {
    actorType: 'agent',
    actorId: agent.id,
    actorEmail: agent.name,
    ...input,
    metadata: {
      agentAppId: agent.id,
      ...(agent.credentialId ? { credentialId: agent.credentialId } : {}),
      ...(input.metadata ?? {}),
    },
  })
}
