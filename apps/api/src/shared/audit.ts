import type Koa from 'koa'
import { sanitizeAgentAuditError, sanitizeAgentAuditMetadata } from './agent-audit-metadata.js'
import { getRequestIp } from './request.js'
import { prisma } from '../../../../server/utils/prisma.js'

export async function writeAuditLog(ctx: Koa.Context, input: {
  actorType: string
  actorId?: string | null
  actorEmail?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  accountId?: string | null
  status?: string
  errorSummary?: string | null
  metadata?: unknown
}) {
  await prisma.auditLog.create({
    data: {
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      accountId: input.accountId ?? null,
      ip: getRequestIp(ctx),
      userAgent: ctx.get('user-agent') || null,
      status: input.status ?? 'success',
      errorSummary: sanitizeAgentAuditError(input.action, input.errorSummary),
      metadataJson: JSON.stringify(sanitizeAgentAuditMetadata(input.action, input.metadata) ?? {}),
    },
  }).catch(() => undefined)
}
