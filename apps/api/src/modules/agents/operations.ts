import type Router from '@koa/router'
import {
  cancelAgentOperationLocal,
  confirmAgentOperationLocal,
  listConfirmableAgentOperationsForUserLocal,
} from './operation-service.js'
import { createHttpError } from '../../shared/errors.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAgentsOperations(router: Router) {
  router.get('/api/agent-operations', async (ctx) => {
    const user = await requireUser(ctx)
    const operations = await listConfirmableAgentOperationsForUserLocal(user)

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: user.role === 'admin' ? 'admin.agentOperation.list' : 'user.agentOperation.list',
      targetType: 'agentOperation',
      metadata: { count: operations.length },
    })

    ctx.body = { operations }
  })

  router.post('/api/agent-operations/:id/confirm', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent 操作 ID 不能为空', 'AGENT_OPERATION_ID_REQUIRED')
    ctx.body = await confirmAgentOperationLocal(ctx, id, user)
  })

  router.post('/api/agent-operations/:id/cancel', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent 操作 ID 不能为空', 'AGENT_OPERATION_ID_REQUIRED')
    ctx.body = await cancelAgentOperationLocal(ctx, id, user)
  })
}
