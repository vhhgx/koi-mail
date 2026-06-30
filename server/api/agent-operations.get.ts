import { listConfirmableAgentOperationsForUser } from '../utils/agent-operations'
import { auditSuccess } from '../utils/audit'
import { requireUser } from '../utils/auth'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const operations = await listConfirmableAgentOperationsForUser(user)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: user.role === 'admin' ? 'admin.agentOperation.list' : 'user.agentOperation.list',
    targetType: 'agentOperation',
    metadata: { count: operations.length },
  })

  return { operations }
})
