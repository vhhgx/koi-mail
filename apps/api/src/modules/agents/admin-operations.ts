import type Router from '@koa/router'
import { cancelAgentOperationLocal, confirmAgentOperationLocal, listAgentOperationsLocal } from './operation-service.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { normalizeQueryString } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAgentsAdminOperations(router: Router) {
  router.get('/api/admin/agent-operations', async (ctx) => {
    const user = await requireUser(ctx)
    const status = normalizeQueryString(ctx.query.status) ?? 'pending'
    const allOperations = await listAgentOperationsLocal(status, await getAuthorizedAccountIds(user))
    let operations = allOperations
    if (user.role !== 'admin') {
      const ownedAgentIds = new Set(
        (await prisma.agentApp.findMany({ where: { createdByUserId: user.id }, select: { id: true } })).map((item) => item.id),
      )
      const allowedAccountIds = new Set(await getAuthorizedAccountIds(user, 'canWrite') ?? [])
      operations = allOperations.filter((op) => (
        ownedAgentIds.has(op.agentAppId) || (op.accountId ? allowedAccountIds.has(op.accountId) : false)
      ))
    }

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.agentOperation.list',
      targetType: 'agentOperation',
      metadata: { status, count: operations.length },
    })

    ctx.body = { operations }
  })

  router.post('/api/admin/agent-operations/:id/confirm', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent 操作 ID 不能为空', 'AGENT_OPERATION_ID_REQUIRED')
    if (user.role !== 'admin') {
      const op = await prisma.agentOperation.findUnique({ where: { id }, select: { accountId: true, agentApp: { select: { createdByUserId: true } } } })
      if (!op) throw createHttpError(404, 'Agent 操作不存在', 'AGENT_OPERATION_NOT_FOUND')
      const allowedAccountIds = new Set(await getAuthorizedAccountIds(user, 'canWrite') ?? [])
      if (op.agentApp?.createdByUserId !== user.id && !(op.accountId && allowedAccountIds.has(op.accountId))) {
        throw createHttpError(403, '无权确认该 Agent 操作', 'AGENT_OPERATION_FORBIDDEN')
      }
    }
    ctx.body = await confirmAgentOperationLocal(ctx, id, user)
  })

  router.post('/api/admin/agent-operations/:id/cancel', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent 操作 ID 不能为空', 'AGENT_OPERATION_ID_REQUIRED')
    if (user.role !== 'admin') {
      const op = await prisma.agentOperation.findUnique({ where: { id }, select: { accountId: true, agentApp: { select: { createdByUserId: true } } } })
      if (!op) throw createHttpError(404, 'Agent 操作不存在', 'AGENT_OPERATION_NOT_FOUND')
      const allowedAccountIds = new Set(await getAuthorizedAccountIds(user, 'canWrite') ?? [])
      if (op.agentApp?.createdByUserId !== user.id && !(op.accountId && allowedAccountIds.has(op.accountId))) {
        throw createHttpError(403, '无权取消该 Agent 操作', 'AGENT_OPERATION_FORBIDDEN')
      }
    }
    ctx.body = await cancelAgentOperationLocal(ctx, id, user)
  })
}
