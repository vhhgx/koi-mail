import type Koa from 'koa'
import { Prisma } from '@prisma/client'
import { getAuthorizedAccountIds } from '../../../../server/utils/auth.js'
import { requireUser } from './session.js'

export async function visibleAuditScope(ctx: Koa.Context): Promise<Prisma.AuditLogWhereInput> {
  const user = await requireUser(ctx)
  return { OR: [
    { accountId: { in: await getAuthorizedAccountIds(user) } },
    { accountId: null, OR: [{ actorId: user.id }, { actorType: 'system' }, { action: { startsWith: 'admin.' } }] },
  ] }
}

export function buildAuditActionFilter(action: string | null, category: string | null) {
  if (action) return { action: { contains: action } }
  if (category === 'attachment_downloads') {
    return {
      action: {
        in: [
          'attachment.download',
          'attachment.download_all',
          'attachment.download_all.partial',
          'agent.attachment.download',
          'mcp.download_attachment',
          'agent.attachment.download.pending',
          'mcp.attachment.download.pending',
        ],
      },
    }
  }
  if (category === 'agent_actions') return { actorType: 'agent' }
  if (category === 'failures') return { status: 'failure' }
  return {}
}
