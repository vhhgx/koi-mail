import type Router from '@koa/router'
import { buildAuditActionFilter, visibleAuditScope } from '../../shared/audit-scope.js'
import { normalizeQueryLimit, normalizeQueryString } from '../../shared/request.js'
import { serializeAuditLog } from '../../shared/agent-audit-metadata.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAdmin } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAdminAudit(router: Router) {
  router.get('/api/admin/audit', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const limit = normalizeQueryLimit(ctx.query.limit, 50, 200)
    const cursor = normalizeQueryString(ctx.query.cursor)
    const action = normalizeQueryString(ctx.query.action)
    const category = normalizeQueryString(ctx.query.category)
    const actorId = normalizeQueryString(ctx.query.actorId)
    const accountId = normalizeQueryString(ctx.query.accountId)
    const targetType = normalizeQueryString(ctx.query.targetType)
    const status = normalizeQueryString(ctx.query.status)
    const logs = await prisma.auditLog.findMany({
      where: {
        ...buildAuditActionFilter(action, category),
        AND: [await visibleAuditScope(ctx)],
        ...(actorId ? { actorId } : {}),
        ...(accountId ? { accountId } : {}),
        ...(targetType ? { targetType } : {}),
        ...(status === 'success' || status === 'failure' ? { status } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    const page = logs.slice(0, limit)

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.audit.list',
      targetType: 'auditLog',
      metadata: { limit, action, category, actorId, accountId, targetType, status },
    })

    ctx.body = {
      logs: page.map(serializeAuditLog),
      nextCursor: logs.length > limit ? page[page.length - 1].id : null,
    }
  })
}
