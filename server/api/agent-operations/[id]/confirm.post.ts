import { confirmAgentOperation } from '../../../utils/agent-operations'
import { requireUser } from '../../../utils/auth'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'AGENT_OPERATION_ID_REQUIRED', 'Agent 操作 ID 不能为空')
  }

  return await confirmAgentOperation(event, id, user)
})
